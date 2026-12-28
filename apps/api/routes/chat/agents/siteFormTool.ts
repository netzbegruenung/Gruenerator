/** `site_form_anlegen`: a link page or business card from the details given, for the chat and MCP. */
import {
  formatBlockTypes,
  LINK_PAGE_NAME,
  showsArticles,
  siteFormLabel,
  type SiteFormat,
  type SiteListItem,
  type SiteOpIssue,
} from '@gruenerator/contracts';
import { tool, type Tool } from 'ai';
import { z } from 'zod';

import { createFormatSite } from '../../../services/sites/createFormatSite.js';
import { siteName } from '../../../services/sites/siteDraftOps.js';
import { createLogger } from '../../../utils/logger.js';

import {
  NO_SESSION,
  groundNote,
  refuseForbiddenAction,
  requireUserId,
  type PersonalToolCtx,
} from './personalDataTools.js';
import { editorPath } from './siteTools.js';

const log = createLogger('siteFormTool');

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
