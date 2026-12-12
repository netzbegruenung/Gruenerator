/**
 * Sites im Chat: `sites_lesen` (eigene Websites, eine Website als Gliederung),
 * `site_anlegen` (neue Website aus einer Beschreibung), `site_bearbeiten`
 * (Operationen auf den Entwurf) und `site_veroeffentlichen`.
 *
 * Ein Weg für jede Änderung: die Operationen gehen über Hocuspocus in das
 * Y.Doc des Entwurfs (`services/sites/siteDraftOps.ts`), so sieht ein offener
 * Editor sie sofort und das nächste Veröffentlichen nimmt sie mit. Der Entwurf
 * ist privat; nach außen sichtbar wird erst `site_veroeffentlichen`, und das
 * fragt über das Freigabe-Gate (`INTERNAL_APPROVAL_REQUIRED_TOOLS`).
 *
 * Montiert nur mit Freischaltung (`state.sitesEntitled`, nur Web) und hinter
 * der Gruppe `sites` (`toolScope.ts`). Die MCP-Werkzeuge
 * (`routes/mcp-server/siteTools.ts`) rufen dieselben Dienste.
 */
import { siteOpInputSchema, SITE_OPS_MAX, type SitePublishIssue } from '@gruenerator/contracts';
import { tool, type Tool } from 'ai';
import { z } from 'zod';

import { createGeneratedSite } from '../../../services/sites/generation/createGeneratedSite.js';
import {
  applySiteDraftOps,
  findSite,
  readSiteOutline,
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

export const SITES_READ_TOOL = 'sites_lesen';
export const SITE_CREATE_TOOL = 'site_anlegen';
export const SITE_EDIT_TOOL = 'site_bearbeiten';
export const SITE_PUBLISH_TOOL = 'site_veroeffentlichen';

export const editorPath = (subdomain: string) => `/sites/${encodeURIComponent(subdomain)}`;

const SITE_REF = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .describe('Adresse (z. B. "anna-beispiel"), Id oder Titel der Website aus sites_lesen');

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
    description: `Liest die eigenen Websites der Person (Sites, öffentlich unter grsites.de). Ohne "site": die Liste (Titel, Adresse, Rolle, Status). Mit "site": die Website als Gliederung — Seitenfelder ("page"), die Unterseiten in Reihenfolge ("pages": Id, slug, title, hidden, rev, path; die erste ist die Startseite) mit ihren Blöcken in Reihenfolge (Id, Typ, Text als Markdown, "rev"), dazu unter "publish", was dem Veröffentlichen noch fehlt.

NUTZE vor jedem site_bearbeiten: die Ids und revs kommen nur von hier. Die Blöcke: hero (Profil oben, fest), about (Über mich, Markdown), text (Textabschnitt: title, subtitle als Vorspann, text als Markdown), quote (Zitat: text, title als Name, subtitle als Funktion), heroImage (Banner mit Bild, Titel, Untertitel), themes (Themenkarten mit Titel, Text, Bild), highlights (Kernpunkte: Karten mit title und kurzem text), milestones (Erfolge: Karten mit title und kurzem text), faq (Fragen: Karten mit title als Frage und text als Antwort in Markdown), actions (Mitmach-Knöpfe: Text und Link), callout (Aufruf-Band: title, text, button, link), socialFeed (Instagram), contact (Kontakt, einmal).`,
    inputSchema: z.object({ site: SITE_REF.optional() }),
    execute: async (args) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      if (!args.site) {
        const sites = await listSitesFor(userId);
        if (sites.length === 0) {
          return { sites: [], note: 'Die Person hat noch keine Website. site_anlegen baut eine.' };
        }
        return {
          sites: sites.map((site) => ({
            titel: site.site_title,
            adresse: site.subdomain,
            rolle: site.role,
            status: site.is_published ? 'veröffentlicht' : 'Entwurf',
            ...(site.group ? { projekt: site.group.name } : {}),
            editor_link: editorPath(site.subdomain),
          })),
        };
      }
      const found = await findSite(userId, args.site);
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
        `Website „${read.outline.page.site_title}“`,
        `Entwurf der Website ${read.outline.subdomain} mit ${read.outline.pages.length} Seite(n) gelesen.`
      );
      return describeOutline(read.outline);
    },
  });
}

export function makeSiteCreateTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Baut eine neue Website (Sites, grsites.de) aus einer Beschreibung: die Standardseite (eine einzelne Seite, ohne Unterseiten; die ergänzt site_bearbeiten) mit Profil, Über mich, Banner, Themen, Mitmachen und Kontakt, Texte und Stockbilder passend zur Beschreibung. Die Website ist danach ein privater Entwurf; die Person öffnet ihn über den Link im Editor. Veröffentlicht ist noch nichts.

REGELN:
- "beschreibung" mit allem, was die Person über sich bzw. das Projekt gesagt hat (Name, Ort, Amt, Themen, Ton). Fehlt Wer und Wofür ganz, frag in EINER kurzen Frage danach.
- "adresse" schlägst du selbst vor: Kleinbuchstaben, Zahlen, Bindestriche, 3 bis 30 Zeichen, meist der Name ("anna-beispiel"). Ist sie vergeben, kommt ein Fehler; nimm dann eine Variante.
- In einem Projekt-Chat entsteht die Website im Projekt, wenn die Person dort Admin ist.
- Danach: Link nennen, und dass sie vor dem Veröffentlichen das Impressum im Editor eintragen muss.`,
    inputSchema: z.object({
      beschreibung: z.string().trim().min(10).max(4000),
      adresse: z.string().trim().min(3).max(30),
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

export function makeSiteEditTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Ändert den Entwurf einer Website mit bis zu ${SITE_OPS_MAX} Operationen, alle oder keine. Vorher sites_lesen: Block- und Karten-Ids und "rev" kommen nur von dort. Ein offener Editor zeigt die Änderung sofort; online geht sie erst mit site_veroeffentlichen.

Operationen ("op"):
- set_page {rev (von page), site_title, tagline, profile_image, variant, header, contact_email, contact_phone}
- set_block {block, rev, title, subtitle, text, image, layout, imagePosition, columns, background, instagramUsername, button, link} — nur Felder, die der Blocktyp hat
- Layout: ein text-Block kann ein Bild neben dem Text tragen ("image", "imagePosition": links|rechts, ohne Angabe rechts; "" entfernt das Bild); themes, highlights und actions zeigen ihre Karten auf breiten Bildschirmen in 2 oder 3 Spalten ("columns": 2|3). Auf dem Handy stehen alle untereinander.
- add_block {type, after?, page?, title?, text?, image?, items?} — neuer Block, ohne "after" ans Ende; "page" (Seiten-Id) bestimmt die Seite, sonst die von "after", sonst die Startseite
- move_block {block, to}, hide_block {block, hidden} — "to" zählt ab 1 auf jeder Seite (Startseite: 1 = direkt unter dem Profil)
- add_page {title, template?: leer|ueber-mich|themen|mitmachen, after?} — neue Unterseite (höchstens 8 Seiten, die Startseite zählt mit); set_subpage {page, rev, title?, slug?, hidden?}; move_page {page, to} (1 = direkt nach der Startseite); remove_page {page, rev} — lieber hidden, wenn die Person nur „weg“ sagt. Unterseiten haben kein Profil; "hidden" nimmt sie nur beim Veröffentlichen heraus.
- Ein Knopf (callout "link", actions "link") kann auf eine Unterseite zeigen: link "page:<Seiten-Id>"
- add_item / set_item {block, item, rev (des Blocks)} / move_item / remove_item — Karten in themes, highlights, milestones, faq und actions; bei actions ist "title" der Knopftext und "link" das Ziel (https://, mailto: oder #anker)
- remove_block {block, rev} — lieber hide_block, wenn die Person nur „weg“ sagt

Texte als einfaches Markdown: Absätze, "## " und "### ", Listen, **fett**, *kursiv*. Bilder als "stock:<Stichwort>" (passendes Stockbild), "mediathek:<id>" (Bild aus der Mediathek der Person, Id aus media) oder ein Bildpfad aus sites_lesen; "" entfernt das Bild. Keine fremden Bild-URLs.

Bei "changed" hat jemand die Website inzwischen geändert: neu lesen, dann mit den neuen revs wiederholen.`,
    inputSchema: z.object({
      site: SITE_REF,
      aenderungen: z.array(siteOpInputSchema).min(1).max(SITE_OPS_MAX),
    }),
    execute: async (args) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      const forbidden = refuseForbiddenAction(state);
      if (forbidden) return forbidden;
      const found = await findSite(userId, args.site);
      if ('error' in found) return { error: found.error };
      const result = await applySiteDraftOps(userId, found.site.id, args.aenderungen);
      if (result.ok) {
        const note = `${args.aenderungen.length} Änderung(en) am Entwurf von ${found.site.subdomain} gespeichert; online erst nach site_veroeffentlichen.`;
        groundNote(sourceRegistry, 'Website geändert', note);
        return {
          ok: true,
          added: result.added,
          note,
          ...(result.outline ? { website: describeOutline(result.outline) } : {}),
        };
      }
      switch (result.code) {
        case 'changed':
          return {
            error: 'changed',
            stale: result.stale,
            note: 'Diese Blöcke wurden seit dem Lesen geändert. Nichts ist gespeichert. Lies die Website neu und wiederhole die Änderung mit den neuen revs.',
          };
        case 'invalid':
          return {
            error: 'invalid',
            issues: result.issues,
            note: 'Nichts ist gespeichert. Korrigiere die genannten Operationen und versuche es erneut.',
          };
        case 'forbidden':
          return { error: 'Die Person darf diese Website nur ansehen, nicht ändern.' };
        case 'not_found':
          return { error: 'Diese Website gibt es nicht oder die Person hat keinen Zugriff.' };
        case 'unavailable':
          return { error: 'Der Entwurf ist gerade nicht erreichbar. Nichts ist gespeichert.' };
      }
    },
  });
}

export function makeSitePublishTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Veröffentlicht den aktuellen Entwurf einer Website unter grsites.de (veroeffentlichen=true) oder nimmt sie offline (false). Nur Admins der Website.

Ruf es auf, wenn die Person das will, ohne vorher „Soll ich?“ zu fragen: die Oberfläche zeigt ihr den Aufruf, und sie erlaubt oder lehnt ab. Fehlt noch etwas (meist das Impressum), kommt die Liste der Hindernisse zurück und nichts ist online.`,
    inputSchema: z.object({ site: SITE_REF, veroeffentlichen: z.boolean() }),
    execute: async (args) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      const forbidden = refuseForbiddenAction(state);
      if (forbidden) return forbidden;
      const found = await findSite(userId, args.site);
      if ('error' in found) return { error: found.error };
      const result = await publishSiteFor(userId, found.site.id, args.veroeffentlichen);
      if (result.ok) {
        const url = publicSiteUrl(result.site.subdomain);
        const note = args.veroeffentlichen
          ? `Website ${result.site.subdomain} ist veröffentlicht${url ? `: ${url}` : ''}.`
          : `Website ${result.site.subdomain} ist offline; der Entwurf bleibt.`;
        groundNote(sourceRegistry, 'Website veröffentlicht', note);
        return { ok: true, ...(url && args.veroeffentlichen ? { oeffentlich: url } : {}), note };
      }
      switch (result.code) {
        case 'not_ready':
          return {
            error: 'Die Website kann noch nicht veröffentlicht werden. Nichts ist online.',
            issues: result.issues,
            note: publishHint(result.issues),
          };
        case 'forbidden':
          return { error: 'Veröffentlichen dürfen nur Admins dieser Website.' };
        case 'not_found':
          return { error: 'Diese Website gibt es nicht oder die Person hat keinen Zugriff.' };
        case 'draft_unreadable':
          return { error: 'Der Entwurf ist gerade nicht erreichbar. Nichts ist geändert.' };
      }
    },
  });
}
