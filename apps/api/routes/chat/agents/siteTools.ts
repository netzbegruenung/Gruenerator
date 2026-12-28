/**
 * Sites im Chat: `sites_lesen` (eigene Websites, eine Website als Gliederung),
 * `site_anlegen` (neue Website aus einer Beschreibung), `site_form_anlegen`
 * (Linktree oder Visitenkarte aus den genannten Angaben), `site_bearbeiten`
 * (Operationen auf den Entwurf) und `site_veroeffentlichen`.
 *
 * Ein Weg für jede Änderung: die Operationen gehen über Hocuspocus in das
 * Y.Doc des Entwurfs (`services/sites/siteDraftOps.ts`), so sieht ein offener
 * Editor sie sofort und das nächste Veröffentlichen nimmt sie mit. Der Entwurf
 * ist privat; nach außen sichtbar wird erst `site_veroeffentlichen`, und das
 * fragt über das Freigabe-Gate (`INTERNAL_APPROVAL_REQUIRED_TOOLS`).
 *
 * Montiert nur mit Freischaltung (`state.sitesEntitled`: Web und der Creator der App) und hinter
 * der Gruppe `sites` (`toolScope.ts`). Die MCP-Werkzeuge
 * (`routes/mcp-server/siteTools.ts`) rufen dieselben Dienste.
 *
 * Im Sites-Editor (`state.siteScope`, die KI-Seitenleiste) sind die Werkzeuge
 * an die offene Website gebunden: "site" entfällt, eine andere Website
 * erreichen sie dort nicht. Jede Änderung eines Turns läuft unter einem
 * gemeinsamen Schlüssel (`undoKeyOf`), mit dem „Zurücknehmen“ unter der
 * Antwort sie wieder herausnimmt (`POST /api/sites/:id/ai-undo`).
 */
import { randomUUID } from 'node:crypto';

import {
  formatBlockTypes,
  LINK_PAGE_NAME,
  showsArticles,
  siteFormLabel,
  siteHeroLayoutSchema,
  siteOpInputSchema,
  SITE_OPS_MAX,
  type SiteFormat,
  type SiteListItem,
  type SiteOpIssue,
  type SitePublishIssue,
} from '@gruenerator/contracts';
import { tool, type Tool } from 'ai';
import { z } from 'zod';

import { type ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';
import { createFormatSite } from '../../../services/sites/createFormatSite.js';
import {
  createGeneratedSite,
  rebuildSiteFromDescription,
} from '../../../services/sites/generation/createGeneratedSite.js';
import {
  applySiteDraftOps,
  findSite,
  readSiteOutline,
  siteName,
  type ApplyOpsResult,
  type SiteOutline,
} from '../../../services/sites/siteDraftOps.js';
import {
  listSitesFor,
  publicSiteUrl,
  publishSiteFor,
} from '../../../services/sites/siteService.js';
import { createLogger } from '../../../utils/logger.js';

import {
  NO_SESSION,
  groundNote,
  refuseForbiddenAction,
  requireUserId,
  type PersonalToolCtx,
} from './personalDataTools.js';

const log = createLogger('siteTools');

const NO_WEBSITE =
  'Die Person hat noch keine Website. site_anlegen baut eine, site_form_anlegen einen Linktree oder eine digitale Visitenkarte.';

export const editorPath = (subdomain: string) => `/sites/${encodeURIComponent(subdomain)}`;

export const SITE_REF = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .describe(
    'Adresse (z. B. "anna-beispiel"), Id oder Titel der Website aus sites_lesen; weglassen im Sites-Editor oder wenn die Person nur eine Website hat'
  );

/** The site a call means: the one open in the editor, else the one the model names. */
export async function targetSite(
  state: ChatGraphState,
  userId: string,
  ref: string | undefined
): Promise<{ site: { id: string; subdomain: string } } | { error: string }> {
  if (state.siteScope) {
    return { site: { id: state.siteScope.siteId, subdomain: state.siteScope.subdomain } };
  }
  if (ref) return findSite(userId, ref);
  // Without a name a person with one website means that one; asking would only cost a turn.
  const sites = await listSitesFor(userId);
  if (sites.length === 1) return { site: sites[0]! };
  if (sites.length === 0) {
    return { error: NO_WEBSITE };
  }
  return {
    error: `Welche Seite? Die Person hat mehrere: ${sites.map(siteName).join(', ')}. Sagt der Auftrag es nicht, frag sie.`,
  };
}

/** One key per turn, shared by every changing call of it, so one „Zurücknehmen“ takes all back. */
const turnUndoKeys = new WeakMap<ChatGraphState, string>();
export function undoKeyOf(state: ChatGraphState, threadId: string | null): string {
  let key = turnUndoKeys.get(state);
  if (!key) {
    key = `${threadId ?? 'chat'}:${randomUUID()}`;
    turnUndoKeys.set(state, key);
  }
  return key;
}

/** Ids of the blocks, cards and pages a list touched, for the editor to show them. */
function changedIds(ops: readonly Record<string, unknown>[], added: readonly { id: string }[]) {
  const ids = new Set<string>();
  for (const op of ops) {
    for (const key of ['block', 'item', 'page'] as const) {
      const value = op[key];
      if (typeof value === 'string') ids.add(value);
    }
  }
  for (const entry of added) ids.add(entry.id);
  return [...ids];
}

/** The answer of a changing call: what changed, how to take it back, and the fresh outline. */
function editAnswer(
  result: ApplyOpsResult,
  ops: readonly Record<string, unknown>[],
  site: { id: string; subdomain: string },
  undoKey: string,
  note: string
) {
  if (!result.ok) return editError(result);
  return {
    ok: true,
    added: result.added,
    changed: changedIds(ops, result.added),
    ...(result.undoable ? { undo: { siteId: site.id, key: undoKey } } : {}),
    note,
    ...(result.outline ? { website: describeOutline(result.outline) } : {}),
  };
}

function editError(result: Exclude<ApplyOpsResult, { ok: true }>) {
  switch (result.code) {
    case 'changed':
      return {
        error: 'changed',
        stale: result.stale,
        note: 'Diese Blöcke wurden seit dem Lesen geändert. Nichts ist gespeichert. Lies die Seite neu und wiederhole die Änderung mit den neuen revs.',
      };
    case 'invalid':
      return {
        error: 'invalid',
        issues: result.issues,
        note: 'Nichts ist gespeichert. Korrigiere die genannten Operationen und versuche es erneut.',
      };
    case 'forbidden':
      return { error: 'Die Person darf diese Seite nur ansehen, nicht ändern.' };
    case 'not_found':
      return { error: 'Diese Website gibt es nicht oder die Person hat keinen Zugriff.' };
    case 'unavailable':
      return { error: 'Der Entwurf ist gerade nicht erreichbar. Nichts ist gespeichert.' };
  }
}

/** What a site lacks before it can go online, said so the model can act on it. */
export function publishHint(issues: readonly SitePublishIssue[]): string {
  const legal = issues.some((issue) => issue.path === 'legal' || issue.path.startsWith('legal.'));
  return legal
    ? 'Das Impressum fehlt. Das trägt die Person selbst im Editor unter „Impressum“ ein; per Chat geht das nicht.'
    : 'Die Hindernisse stehen mit Pfad in `issues`; behebe sie mit site_bearbeiten.';
}

function describeOutline(outline: SiteOutline) {
  return {
    ...outline,
    editor_link: editorPath(outline.subdomain),
    ...(outline.is_published ? { oeffentlich: publicSiteUrl(outline.subdomain) } : {}),
  };
}

export function makeSitesReadTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Liest die eigenen Websites der Person (Sites, öffentlich unter grsites.de). Ohne "site": die Liste (Titel, Adresse, form: website|links|card, Rolle, Status, öffentliche Adresse). Zu den Sites gehören auch Linktrees (form links, sichtbarer Name „${LINK_PAGE_NAME}“) und digitale Visitenkarten (form card); "page.format" sagt, was eine Seite ist, "artikel_quelle", woher ein Linktree seine Artikel zeigt. Mit "site": die Website als Gliederung — Seitenfelder ("page"), die Unterseiten in Reihenfolge ("pages": Id, slug, title, hidden, rev, path; die erste ist die Startseite) mit ihren Blöcken in Reihenfolge (Id, Typ, Text als Markdown, "rev"), dazu unter "publish", was dem Veröffentlichen noch fehlt.

NUTZE vor jedem site_bearbeiten: die Ids und revs kommen nur von hier. Die Blöcke: hero (Profil oben, fest; layout, claim = Spruch auf dem Foto, claim_highlight = das Wort darin in Akzentfarbe), about (Über mich, Markdown), text (Textabschnitt: title, subtitle als Vorspann, text als Markdown), quote (Zitat: text, title als Name, subtitle als Funktion), heroImage (Banner mit Bild, Titel, Untertitel), themes (Themenkarten mit Titel, Text, Bild), highlights (Kernpunkte: Karten mit title und kurzem text), milestones (Erfolge: Karten mit title und kurzem text), faq (Fragen: Karten mit title als Frage und text als Antwort in Markdown), actions (Mitmach-Knöpfe: Text und Link), callout (Aufruf-Band: title, text, button, link), socialFeed (Instagram), contact (Kontakt, einmal).`,
    inputSchema: z.object({ site: SITE_REF.optional() }),
    execute: async (args) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      if (!args.site && !state.siteScope) {
        const sites = await listSitesFor(userId);
        if (sites.length === 0) {
          return { sites: [], note: NO_WEBSITE };
        }
        return {
          sites: sites.map((site) => ({
            titel: site.site_title,
            adresse: site.subdomain,
            form: site.preview?.format?.kind ?? 'website',
            rolle: site.role,
            status: site.is_published ? 'veröffentlicht' : 'Entwurf',
            ...(site.is_published ? { oeffentlich: publicSiteUrl(site.subdomain) } : {}),
            ...(site.group ? { projekt: site.group.name } : {}),
            editor_link: editorPath(site.subdomain),
          })),
        };
      }
      const found = await targetSite(state, userId, args.site);
      if ('error' in found) return { error: found.error };
      const read = await readSiteOutline(userId, found.site.id);
      if (!read.ok) {
        return {
          error:
            read.code === 'unavailable'
              ? 'Der Entwurf ist gerade nicht erreichbar.'
              : 'Diese Website gibt es nicht oder die Person hat keinen Zugriff.',
        };
      }
      groundNote(
        sourceRegistry,
        `${siteFormLabel(read.outline.page.format)} „${read.outline.page.site_title}“`,
        `Entwurf der ${siteFormLabel(read.outline.page.format)} ${read.outline.subdomain} mit ${read.outline.pages.length} Seite(n) gelesen.`
      );
      return describeOutline(read.outline);
    },
  });
}

export function makeSiteCreateTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Baut eine neue Website (Sites, grsites.de) aus einer Beschreibung: die Standardseite (eine einzelne Seite, ohne Unterseiten; die ergänzt site_bearbeiten) mit Profil, Über mich, Banner, Themen, Mitmachen und Kontakt, Texte und Stockbilder passend zur Beschreibung. Die Website ist danach ein privater Entwurf; die Person öffnet ihn über den Link im Editor. Veröffentlicht ist noch nichts. Einen Linktree oder eine digitale Visitenkarte legt dieses Werkzeug nicht an, das macht site_form_anlegen.

REGELN:
- "beschreibung" mit allem, was die Person über sich bzw. das Projekt gesagt hat (Name, Ort, Amt, Themen, Ton). Fehlt Wer und Wofür ganz, frag in EINER kurzen Frage danach.
- "adresse" schlägst du selbst vor: Kleinbuchstaben, Zahlen, Bindestriche, 3 bis 30 Zeichen, meist der Name ("anna-beispiel"). Ist sie vergeben, kommt ein Fehler; nimm dann eine Variante.
- "kopf" (portrait|vollbild|karte) und "blog" nur, wenn die Person es gewählt hat; ohne Angabe Porträt und kein Blog.
- In einem Projekt-Chat entsteht die Website im Projekt, wenn die Person dort Admin ist.
- Danach: Link nennen, und dass sie vor dem Veröffentlichen das Impressum im Editor eintragen muss.`,
    inputSchema: z.object({
      beschreibung: z.string().trim().min(10).max(4000),
      adresse: z.string().trim().min(3).max(30),
      kopf: siteHeroLayoutSchema
        .optional()
        .describe('Der Kopf der Seite: Porträt (Foto neben dem Namen), Vollbild oder Karte'),
      blog: z.boolean().optional().describe('true: mit Blog („Neueste Artikel“ auf der Seite)'),
      im_projekt: z
        .boolean()
        .optional()
        .describe('Nur im Projekt-Chat: false legt sie privat statt im Projekt an'),
    }),
    execute: async (args, { abortSignal }) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      const forbidden = refuseForbiddenAction(state);
      if (forbidden) return forbidden;
      const groupId = state.project && args.im_projekt !== false ? state.project.id : null;
      try {
        const created = await createGeneratedSite(userId, {
          description: args.beschreibung,
          subdomain: args.adresse.toLowerCase(),
          email: '',
          locale: state.userLocale,
          groupId,
          design: { heroLayout: args.kopf ?? 'portrait', blog: args.blog ? 'cards' : 'none' },
          signal: abortSignal ?? new AbortController().signal,
        });
        if (!created.ok) return { error: created.message };
        const link = editorPath(created.site.subdomain);
        const note = `Website „${created.site.site_title}“ als privater Entwurf angelegt: ${link}. Vor dem Veröffentlichen fehlt noch das Impressum, das die Person im Editor einträgt.`;
        groundNote(sourceRegistry, 'Website angelegt', note);
        return {
          ok: true,
          titel: created.site.site_title,
          adresse: created.site.subdomain,
          editor_link: link,
          note,
        };
      } catch (err) {
        log.warn(`[site-create] failed: ${err instanceof Error ? err.message : String(err)}`);
        return { error: 'Die Website konnte gerade nicht angelegt werden. Nichts ist angelegt.' };
      }
    },
  });
}

const shortText = z.string().trim().max(200);

/** Sentence about the articles a new link page shows; only asked for when it shows any. */
function articleSentence(source: SiteListItem | null, sources: readonly SiteListItem[]) {
  if (source) {
    const from = `Neue Artikel kommen aus ${siteName(source)}.`;
    return source.is_published
      ? from
      : `${from} Diese Website ist noch nicht veröffentlicht; bis dahin stehen nur die festen Links da.`;
  }
  if (sources.length > 1) {
    return `Mehrere Seiten haben Artikel: ${sources.map(siteName).join(', ')}. Keine ist als Quelle gesetzt; frag, welche, und setz sie mit site_bearbeiten (set_format posts_from).`;
  }
  return 'Keine veröffentlichte Website mit Artikeln gefunden, deshalb erscheinen noch keine.';
}

export function makeSiteFormCreateTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Legt einen Linktree (sichtbarer Name „${LINK_PAGE_NAME}“, form links) oder eine digitale Visitenkarte (form card) als privaten Entwurf unter grsites.de an. Für gedruckte Visitenkarten ist der Druckbereich da, nicht dieses Werkzeug. Es läuft kein Modell und nichts wird erfunden: Die Seite enthält genau das, was du übergibst.

REGELN:
- Nur Angaben, die die Person selbst gemacht hat. Keine Beispiel-Links, keine geratenen Kontaktdaten, keine erfundenen Texte.
- Fehlen Links oder Kontaktdaten, frag in EINER Frage danach. Sagt die Person, sie trage sie später ein, leg ohne sie an.
- "name" ist der Name auf der Seite, "adresse" schlägst du selbst vor (Kleinbuchstaben, Zahlen, Bindestriche, 3 bis 30 Zeichen).
- "anschrift" nur, wenn die Person sie öffentlich auf der Seite haben will.
- Danach: Editor-Link nennen, was noch leer ist, und dass vor dem Veröffentlichen das Impressum fehlt.`,
    inputSchema: z.object({
      form: z.enum(['links', 'card']),
      design: z
        .enum(['klar', 'plakat', 'kacheln', 'karte', 'bild'])
        .optional()
        .describe('links: klar (Standard), plakat, kacheln; card: karte (Standard), bild, plakat'),
      adresse: z.string().trim().min(3).max(30),
      name: z.string().trim().min(1).max(200),
      funktion: shortText.optional().describe('Amt oder Rolle, steht unter dem Namen'),
      foto: shortText.optional().describe('„mediathek:<id>“; nur ein eigenes Foto der Person'),
      telefon: shortText.optional(),
      email: shortText.optional(),
      kanaele: z
        .object({
          instagram: shortText.optional(),
          facebook: shortText.optional(),
          twitter: shortText.optional(),
          linkedin: shortText.optional(),
          mastodon: shortText.optional(),
          youtube: shortText.optional(),
        })
        .optional()
        .describe('Adressen der Kanäle, https://…'),
      farbe: z.enum(['dunkel', 'hell', 'leuchtend']).optional(),
      links: z
        .array(z.object({ text: z.string().trim().min(1), link: z.string().trim().min(1) }))
        .max(6)
        .optional()
        .describe('Die Knöpfe eines Linktrees (klar, plakat), der erste ist der Hauptlink'),
      themen: z
        .array(z.object({ titel: z.string().trim().min(1), text: z.string().trim() }))
        .max(6)
        .optional()
        .describe('Themen eines Linktrees (klar, plakat)'),
      artikel_aus: shortText
        .optional()
        .describe('Nur links: Adresse, Id oder Titel der Website, deren Artikel erscheinen'),
      live: z.boolean().optional().describe('Nur links: false zeigt keine neuen Artikel'),
      kurztext: shortText.optional().describe('Nur card: ein, zwei Sätze (Plakat höchstens 80)'),
      anschrift: shortText.optional().describe('Nur card, nur wenn sie öffentlich sein soll'),
      im_projekt: z
        .boolean()
        .optional()
        .describe('Nur im Projekt-Chat: false legt sie privat statt im Projekt an'),
    }),
    execute: async (args) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      const forbidden = refuseForbiddenAction(state);
      if (forbidden) return forbidden;
      const invalid = (issues: SiteOpIssue[]) => ({
        error: 'invalid',
        issues,
        note: 'Nichts ist angelegt. Korrigiere die genannten Angaben und versuche es erneut.',
      });

      // A field of the other form would be dropped without a word.
      const foreign =
        args.form === 'links'
          ? (['kurztext', 'anschrift'] as const)
          : (['artikel_aus', 'live'] as const);
      const misplaced = foreign.filter((key) => args[key] !== undefined);
      if (misplaced.length > 0) {
        const only = args.form === 'links' ? 'die Visitenkarte' : 'den Linktree';
        return invalid(misplaced.map((path) => ({ path, message: `Gibt es nur für ${only}` })));
      }

      const format = {
        kind: args.form,
        design: args.design ?? (args.form === 'links' ? 'klar' : 'karte'),
        ...(args.kurztext ? { intro: args.kurztext } : {}),
        ...(args.anschrift ? { address: args.anschrift } : {}),
        ...(args.live !== undefined ? { live: args.live } : {}),
        ...(args.artikel_aus ? { postsFrom: args.artikel_aus } : {}),
      } as SiteFormat;
      const socialLinks = Object.fromEntries(
        Object.entries(args.kanaele ?? {}).filter((entry): entry is [string, string] => !!entry[1])
      );

      try {
        const created = await createFormatSite(userId, {
          subdomain: args.adresse.toLowerCase(),
          groupId: state.project && args.im_projekt !== false ? state.project.id : null,
          format,
          name: args.name,
          ...(args.funktion ? { tagline: args.funktion } : {}),
          ...(args.email ? { email: args.email } : {}),
          ...(args.telefon ? { phone: args.telefon } : {}),
          ...(Object.keys(socialLinks).length > 0 ? { socialLinks } : {}),
          ...(args.foto ? { profileImage: args.foto } : {}),
          ...(args.farbe ? { variant: args.farbe } : {}),
          content: {
            links: args.links?.map(({ text, link }) => ({ title: text, link })),
            themes: args.themen?.map(({ titel, text }) => ({ title: titel, text })),
          },
        });
        if (!created.ok) {
          return created.code === 'invalid' ? invalid(created.issues) : { error: created.message };
        }

        const drawn = formatBlockTypes(format) ?? [];
        const missing = Object.entries({
          funktion: !args.funktion,
          foto: !args.foto,
          telefon: !args.telefon,
          email: !args.email,
          kanaele: Object.keys(socialLinks).length === 0,
          links: drawn.includes('actions') && !args.links?.length,
          themen: drawn.includes('themes') && !args.themen?.length,
          kurztext: args.form === 'card' && !args.kurztext,
          anschrift: args.form === 'card' && !args.anschrift,
        }).flatMap(([field, empty]) => (empty ? [field] : []));

        const label = siteFormLabel(format);
        const link = editorPath(created.site.subdomain);
        const note = [
          `${label} „${created.site.site_title}“ als privater Entwurf angelegt: ${link}.`,
          ...(showsArticles(format) ? [articleSentence(created.source, created.sources)] : []),
          ...(missing.length > 0 ? [`Noch leer: ${missing.join(', ')}.`] : []),
          'Vor dem Veröffentlichen fehlt noch das Impressum, das die Person im Editor einträgt.',
        ].join(' ');
        groundNote(sourceRegistry, `${label} angelegt`, note);
        return {
          ok: true,
          titel: created.site.site_title,
          adresse: created.site.subdomain,
          form: args.form,
          design: format.design,
          editor_link: link,
          leer: missing,
          note,
        };
      } catch (err) {
        log.warn(`[site-form-create] failed: ${err instanceof Error ? err.message : String(err)}`);
        return { error: 'Die Seite konnte gerade nicht angelegt werden. Nichts ist angelegt.' };
      }
    },
  });
}

/**
 * The site creator's sketch: what the conversation has learned so far, drawn on the phone
 * beside the chat. No side effect; the client's tool card hands the arguments to the preview.
 */
export function makeSiteSketchTool(): Tool {
  return tool({
    description: `Zeichnet die entstehende Website als Skizze auf das Handy neben dem Gespräch, ohne etwas anzulegen. Ruf es jedes Mal, wenn du etwas Neues über die Seite erfahren hast (Name, Über mich, Themen, Adresse, Kopf, Blog), mit allem, was du bisher weißt, und stell danach die nächste Frage. Erwähne die Skizze nicht.`,
    inputSchema: z.object({
      name: z.string().trim().max(80).optional().describe('Name der Person bzw. des Projekts'),
      ueber: z
        .string()
        .trim()
        .max(400)
        .optional()
        .describe('Zwei, drei Sätze „Über mich“ in der Ich-Form, aus dem, was die Person sagte'),
      themen: z
        .array(z.string().trim().min(1).max(60))
        .max(4)
        .optional()
        .describe('Die Themen der Person als kurze Überschriften'),
      adresse: z.string().trim().max(30).optional().describe('Die vereinbarte Adresse'),
      kopf: siteHeroLayoutSchema.optional(),
      blog: z.boolean().optional(),
      frage: z
        .enum(['kopf', 'blog'])
        .optional()
        .describe(
          'Die Ja/Nein-Frage, die du gleich stellst, zum Vorschlag in kopf bzw. blog: das Handy zeigt ihn markiert, darunter Ja und Nein. Nach dem Ja ohne frage rufen.'
        ),
    }),
    execute: () => Promise.resolve({ ok: true }),
  });
}

export function makeSiteEditTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Ändert den Entwurf einer Website mit bis zu ${SITE_OPS_MAX} Operationen, alle oder keine. Vorher sites_lesen: Block- und Karten-Ids und "rev" kommen nur von dort. Ein offener Editor zeigt die Änderung sofort; online geht sie erst mit site_veroeffentlichen.

Operationen ("op"):
- set_page {rev (von page), site_title, tagline, profile_image, profile_image_focus, variant, header, contact_email, contact_phone, social_links} — tagline ist auch die Beschreibung für Suchmaschinen und bei Linktree und Visitenkarte die Funktion unter dem Namen; variant (dunkel|hell|leuchtend) ist das Farbschema der ganzen Seite, header (weiss|farbig) der Kopf; social_links {instagram|facebook|twitter|linkedin|mastodon|youtube: "https://…"}, "" entfernt eine Plattform
- set_block {block, rev, title, subtitle, text, image, image_focus, layout, imagePosition, columns, background, heading_bar, instagramUsername, button, link, claim, claim_highlight} — nur Felder, die der Blocktyp hat; background (weiss|hell|dunkel|leuchtend, null = wie das Farbschema) und heading_bar (Strich unter der Überschrift) gehen bei jedem Block; hero: layout (portrait|vollbild|karte|balken; karte = Text auf heller Karte unter dem Foto, balken = jede Spruchzeile auf eigenem Balken), claim (Spruch, höchstens 90 Zeichen, "" entfernt ihn) und claim_highlight (Wort daraus in Akzentfarbe); image_focus {x, y} in 0|25|50|75|100 legt den Bildausschnitt fest (heroImage, contact, Karten), null = Mitte
- Layout: ein text-Block kann ein Bild neben dem Text tragen ("image", "imagePosition": links|rechts, ohne Angabe rechts; "" entfernt das Bild); themes und actions tragen eine eigene Überschrift ("title", "" = Standard „Meine Themen“ bzw. „Mach mit“), posts den Text des Links zu allen Artikeln ("button", "" = „Alle Artikel“); themes, highlights und actions zeigen ihre Karten auf breiten Bildschirmen in 2 oder 3 Spalten ("columns": 2|3). Auf dem Handy stehen alle untereinander.
- duplicate_block {block} — Kopie direkt dahinter, mit Karten und Texten
- add_block {type, after?, page?, items?, dazu die Felder von set_block ohne rev} — neuer Block, ohne "after" ans Ende; "page" (Seiten-Id) bestimmt die Seite, sonst die von "after", sonst die Startseite
- Zitat (quote): text ist nur der Satz, ohne Anführungszeichen (die setzt die Seite) und ohne Namen; der Name steht in title, die Funktion in subtitle
- move_block {block, to}, hide_block {block, hidden} — "to" zählt ab 1 auf jeder Seite (Startseite: 1 = direkt unter dem Profil)
- add_page {title, template?: leer|ueber-mich|themen|mitmachen, after?} — neue Unterseite (höchstens 8 Seiten, die Startseite zählt mit); set_subpage {page, rev, title?, slug?, hidden?}; move_page {page, to} (1 = direkt nach der Startseite); remove_page {page, rev} — lieber hidden, wenn die Person nur „weg“ sagt. Unterseiten haben kein Profil; "hidden" nimmt sie nur beim Veröffentlichen heraus.
- Ein Knopf (callout "link", actions "link") kann auf eine Unterseite zeigen: link "page:<Seiten-Id>"
- add_item / set_item {block, item, rev (des Blocks)} / move_item / remove_item — Karten in themes, highlights, milestones, faq und actions; bei actions ist "title" der Knopftext und "link" das Ziel (https://, mailto: oder #anker)
- remove_block {block, rev} — lieber hide_block, wenn die Person nur „weg“ sagt
- reset_page {page, rev} — leert eine Seite bis auf das Profil; danach in derselben Liste neu befüllen (eine ganz neue Startseite aus einer Beschreibung baut einfacher site_neu_aufbauen)
- move_item {block, item, to} zählt ab 0 (0 = ganz oben); eine neue Karte hat ihre Id erst nach dem Speichern und wird danach verschoben

Linktrees und digitale Visitenkarten (page.format gesetzt) haben nur eine Seite:
- set_format {rev (von page), design, intro, address, live, posts_from} — design: klar|plakat|kacheln beim Linktree, karte|bild|plakat bei der Visitenkarte; intro (Kurztext, höchstens 160, beim Plakat 80 Zeichen) und address (Anschrift) nur bei Visitenkarten, "" entfernt; live (neue Artikel zeigen) und posts_from (Id, Adresse oder Titel der Website, deren Artikel erscheinen, "" = die eigenen) nur beim Linktree
- Linktree „klar“ und „plakat“ zeigen nur actions (die Links, höchstens 6; der erste ist der grüne Hauptlink) und themes (höchstens 6). „kacheln“ und Visitenkarten zeigen keine Bausteine: dort zählen set_page (Name, Funktion, Foto, Telefon, Mail, social_links) und set_format
- Links nur https:// oder mailto:
- variant beim Linktree: „klar“ hell = Sand, leuchtend = Eukalyptus, dunkel = Tanne; „plakat“ hell = Sand, leuchtend = Grün, dunkel = Nacht

Texte als einfaches Markdown: Absätze, "## " und "### ", Listen, **fett**, *kursiv*, <u>unterstrichen</u>, Links als [Text](https://…). Übernimm beim Umschreiben die Links und Hervorhebungen aus sites_lesen, sonst gehen sie verloren. Bilder als "stock:<Stichwort>" (passendes Stockbild), "mediathek:<id>" (Bild aus der Mediathek der Person, Id aus media) oder ein Bildpfad aus sites_lesen; "" entfernt das Bild. Keine fremden Bild-URLs.

Bei "changed" hat jemand die Website inzwischen geändert: neu lesen, dann mit den neuen revs wiederholen.`,
    inputSchema: z.object({
      site: SITE_REF.optional(),
      aenderungen: z.array(siteOpInputSchema).min(1).max(SITE_OPS_MAX),
    }),
    execute: async (args) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      const forbidden = refuseForbiddenAction(state);
      if (forbidden) return forbidden;
      const found = await targetSite(state, userId, args.site);
      if ('error' in found) return { error: found.error };
      const undoKey = undoKeyOf(state, ctx.threadId);
      const result = await applySiteDraftOps(userId, found.site.id, args.aenderungen, { undoKey });
      // All three forms are feminine nouns in German, so one sentence fits each.
      const form =
        result.ok && result.outline ? siteFormLabel(result.outline.page.format) : 'Website';
      const note = `${args.aenderungen.length} Änderung(en) am Entwurf der ${form} ${found.site.subdomain} gespeichert; online erst nach site_veroeffentlichen.`;
      if (result.ok) groundNote(sourceRegistry, `${form} geändert`, note);
      return editAnswer(result, args.aenderungen, found.site, undoKey, note);
    },
  });
}

export function makeSiteRebuildTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Baut die Startseite einer BESTEHENDEN Website aus einer Beschreibung ganz neu: Titel, Untertitel, Spruch und alle Blöcke der Startseite werden ersetzt (Profil, Über mich, Banner, Themen, Mitmachen, Instagram, Kontakt, mit Stockbildern). Unterseiten, Impressum und Farbschema bleiben. Dauert bis zu zwei Minuten.

Nur wenn die Person die Seite neu aufbauen bzw. von vorn anfangen will. Einzelne Änderungen macht site_bearbeiten. Ruf es auf, ohne vorher „Soll ich?“ zu fragen: die Oberfläche zeigt ihr den Aufruf, und sie erlaubt oder lehnt ab.`,
    inputSchema: z.object({
      site: SITE_REF.optional(),
      beschreibung: z
        .string()
        .trim()
        .min(10)
        .max(4000)
        .describe(
          'Alles, was die Person über sich bzw. das Projekt gesagt hat (Name, Ort, Amt, Themen, Ton)'
        ),
    }),
    execute: async (args, { abortSignal }) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      const forbidden = refuseForbiddenAction(state);
      if (forbidden) return forbidden;
      const found = await targetSite(state, userId, args.site);
      if ('error' in found) return { error: found.error };
      const undoKey = undoKeyOf(state, ctx.threadId);
      try {
        const result = await rebuildSiteFromDescription(userId, found.site.id, {
          description: args.beschreibung,
          locale: state.userLocale,
          signal: abortSignal ?? new AbortController().signal,
          undoKey,
        });
        if (!result.ok && result.code === 'generation_failed') return { error: result.message };
        const note = `Startseite von ${found.site.subdomain} neu aufgebaut; Unterseiten und Impressum sind unverändert. Online erst nach site_veroeffentlichen.`;
        if (result.ok) groundNote(sourceRegistry, 'Website neu aufgebaut', note);
        return editAnswer(result, [], found.site, undoKey, note);
      } catch (err) {
        log.warn(`[site-rebuild] failed: ${err instanceof Error ? err.message : String(err)}`);
        return {
          error: 'Die Website konnte gerade nicht neu aufgebaut werden. Nichts ist geändert.',
        };
      }
    },
  });
}

export function makeSitePublishTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Veröffentlicht den aktuellen Entwurf einer Website unter grsites.de (veroeffentlichen=true) oder nimmt sie offline (false). Nur Admins der Website.

Ruf es auf, wenn die Person das will, ohne vorher „Soll ich?“ zu fragen: die Oberfläche zeigt ihr den Aufruf, und sie erlaubt oder lehnt ab. Fehlt noch etwas (meist das Impressum), kommt die Liste der Hindernisse zurück und nichts ist online.`,
    inputSchema: z.object({ site: SITE_REF.optional(), veroeffentlichen: z.boolean() }),
    execute: async (args) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      const forbidden = refuseForbiddenAction(state);
      if (forbidden) return forbidden;
      const found = await targetSite(state, userId, args.site);
      if ('error' in found) return { error: found.error };
      const result = await publishSiteFor(userId, found.site.id, args.veroeffentlichen);
      if (result.ok) {
        const url = publicSiteUrl(result.site.subdomain);
        const form = siteFormLabel(result.site.sections?.format);
        const note = args.veroeffentlichen
          ? `${form} ${result.site.subdomain} ist veröffentlicht${url ? `: ${url}` : ''}.`
          : `${form} ${result.site.subdomain} ist offline; der Entwurf bleibt.`;
        groundNote(
          sourceRegistry,
          `${form} ${args.veroeffentlichen ? 'veröffentlicht' : 'offline genommen'}`,
          note
        );
        return { ok: true, ...(url && args.veroeffentlichen ? { oeffentlich: url } : {}), note };
      }
      switch (result.code) {
        case 'not_ready':
          return {
            error: 'Die Seite kann noch nicht veröffentlicht werden. Nichts ist online.',
            issues: result.issues,
            note: publishHint(result.issues),
          };
        case 'forbidden':
          return { error: 'Veröffentlichen dürfen nur Admins dieser Seite.' };
        case 'not_found':
          return { error: 'Diese Website gibt es nicht oder die Person hat keinen Zugriff.' };
        case 'draft_unreadable':
          return { error: 'Der Entwurf ist gerade nicht erreichbar. Nichts ist geändert.' };
      }
    },
  });
}
