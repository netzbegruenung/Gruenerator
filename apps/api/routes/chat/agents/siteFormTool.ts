/** `site_form_anlegen`: a link page or business card from the details given, for the chat and MCP. */
import {
  formatBlockTypes,
  LINK_PAGE_NAME,
  proposalDesigns,
  proposalFormat,
  publishedSiteFormatSchema,
  showsArticles,
  siteFormFieldSchema,
  siteFormLabel,
  siteFormProposalSchema,
  slugifyName,
  type SiteFormat,
  type SiteFormDesign,
  type SiteFormKind,
  type SiteFormProposalPage,
  type SiteListItem,
  type SiteOpIssue,
} from '@gruenerator/contracts';
import { tool, type Tool } from 'ai';
import { z } from 'zod';

import {
  checkFormatSite,
  createFormatSite,
  type CreateFormatSiteInput,
} from '../../../services/sites/createFormatSite.js';
import { siteName } from '../../../services/sites/siteDraftOps.js';
import { suggestFormFields } from '../../../services/sites/siteFormSuggestions.js';
import { createLogger } from '../../../utils/logger.js';
import { resolveSharepicAuthorName } from '../services/artifactGeneration.js';
import { awaitingConfirmation } from '../services/awaitingConfirmation.js';
import { emitToolConfirmAction, newActionId } from '../services/confirmActionService.js';

import {
  NO_SESSION,
  groundNote,
  refuseForbiddenAction,
  requireUserId,
  type PersonalToolCtx,
} from './personalDataTools.js';
import { editorPath } from './siteTools.js';
import { EndgueltigerWerkzeugFehler } from './toolFailure.js';

const log = createLogger('siteFormTool');

const shortText = z.string().trim().max(200);

/** Choosing a design takes longer than confirming a sentence. */
const CARD_TTL_SECONDS = 24 * 60 * 60;

/** The designs that can show what was given; „Plakat“ allows less text than the others. */
function fittingDesigns(kind: SiteFormKind, page: SiteFormProposalPage, first?: SiteFormDesign) {
  return proposalDesigns(kind, page, first).filter(
    (design) => publishedSiteFormatSchema.safeParse(proposalFormat(kind, design, page)).success
  );
}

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
    description: `Legt einen Linktree (sichtbarer Name „${LINK_PAGE_NAME}“, form links) oder eine digitale Visitenkarte (form card) als privaten Entwurf unter grsites.de an. Für gedruckte Visitenkarten nennst du stattdessen die Druckvorlagen: [Visitenkarten drucken](/vorlagen?cat=print&druck=visitenkarte). Es läuft kein Modell und nichts wird erfunden: Die Seite enthält genau das, was du übergibst.

ABLAUF:
1. Nimm, was in der Nachricht steht und was du aus sites_lesen weißt.
2. Fehlt etwas Wichtiges (Karte: ein Kontaktweg aus Telefon, E-Mail oder Kanal; Linktree: ein Link oder eine Website mit Artikeln), stell höchstens EINE Frage mit ask_human und den beiden Optionen „In alten Chats suchen“ und „Ohne weitermachen“. Fehlt etwas Unwichtiges, frag nicht. Auch der Name ist kein Grund zu fragen: Ohne "name" steht der aus dem Profil da.
3. In alten Chats suchst du nur nach „In alten Chats suchen“ oder auf ausdrücklichen Wunsch (search_threads). Danach fragst du nicht noch einmal, sondern übergibst die Funde in "funde"; die Person hakt auf der Karte an, was stimmt.
4. Dann ruf dieses Werkzeug auf. Ohne "design" sieht die Person drei Designs zur Auswahl; angelegt ist dann noch nichts. "design" nur setzen, wenn die Person eines genannt hat.

REGELN:
- Werte aus search_threads nie als Angabe der Person übergeben, immer als Fund in "funde".
- Nur Angaben, die die Person in diesem Chat gemacht hat. Eine Nummer oder Adresse aus dem Gedächtnis gehört nicht ungefragt auf eine öffentliche Seite: weglassen. Keine Beispiel-Links, keine geratenen Kontaktdaten, keine erfundenen Texte.
- Nach „Ohne weitermachen“ oder „trage ich später ein“ rufst du dieses Werkzeug sofort mit dem auf, was da ist, auch wenn Name oder Kontaktweg fehlen. Das ist kein Abbruch.
- "name" ist der Name auf der Seite, "adresse" schlägst du selbst vor (Kleinbuchstaben, Zahlen, Bindestriche, 3 bis 30 Zeichen).
- "anschrift" nur, wenn die Person sie öffentlich auf der Seite haben will.
- Danach: Editor-Link nennen, was noch leer ist, und dass vor dem Veröffentlichen das Impressum fehlt.`,
    inputSchema: z.object({
      form: z.enum(['links', 'card']),
      design: z
        .enum(['klar', 'plakat', 'kacheln', 'karte', 'bild'])
        .optional()
        .describe('links: klar (Standard), plakat, kacheln; card: karte (Standard), bild, plakat'),
      adresse: z
        .string()
        .trim()
        .min(3)
        .max(30)
        .optional()
        .describe('Ohne Angabe entsteht sie aus dem Namen'),
      name: z
        .string()
        .trim()
        .min(1)
        .max(200)
        .optional()
        .describe('Weglassen, wenn du ihn nicht kennst: Dann steht der Name aus dem Profil da'),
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
      funde: z
        .array(
          z.object({
            feld: siteFormFieldSchema,
            wert: z.string().trim().min(1).max(500),
            chat: z.string().trim().min(1).describe('Id des Chats aus search_threads'),
          })
        )
        .max(12)
        .optional()
        .describe('Nur Werte, die du mit search_threads in früheren Chats gefunden hast'),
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

      const name = args.name ?? (await resolveSharepicAuthorName(userId));
      if (!name) {
        return invalid([{ path: 'name', message: 'Im Profil steht keiner; frag die Person' }]);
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

      const groupId = state.project && args.im_projekt !== false ? state.project.id : null;
      const content = {
        ...(args.links
          ? { links: args.links.map(({ text, link }) => ({ title: text, link })) }
          : {}),
        ...(args.themen
          ? { themes: args.themen.map(({ titel, text }) => ({ title: titel, text })) }
          : {}),
      };
      const input: CreateFormatSiteInput = {
        subdomain:
          args.adresse?.toLowerCase() ?? slugifyName(name, 'seite').slice(0, 30).replace(/-$/, ''),
        groupId,
        format,
        name,
        ...(args.funktion ? { tagline: args.funktion } : {}),
        ...(args.email ? { email: args.email } : {}),
        ...(args.telefon ? { phone: args.telefon } : {}),
        ...(Object.keys(socialLinks).length > 0 ? { socialLinks } : {}),
        ...(args.foto ? { profileImage: args.foto } : {}),
        ...(args.farbe ? { variant: args.farbe } : {}),
        content,
      };

      /** The card with the designs; null when there is nothing left to choose. */
      const propose = async (threadId: string) => {
        const checked = await checkFormatSite(userId, input);
        if (!checked.ok) {
          return checked.code === 'invalid' ? invalid(checked.issues) : { error: checked.message };
        }
        const page: SiteFormProposalPage = {
          name: input.name,
          ...(input.tagline ? { tagline: input.tagline } : {}),
          ...(input.phone ? { phone: input.phone } : {}),
          ...(input.email ? { email: input.email } : {}),
          ...(input.socialLinks ? { socialLinks: input.socialLinks } : {}),
          ...(checked.profileImage ? { image: checked.profileImage } : {}),
          ...(input.variant ? { variant: input.variant } : {}),
          ...(args.kurztext ? { intro: args.kurztext } : {}),
          ...(args.anschrift ? { address: args.anschrift } : {}),
          ...(args.live !== undefined ? { live: args.live } : {}),
          ...(checked.source ? { postsFrom: checked.source.id } : {}),
          ...content,
        };
        const suggested = await suggestFormFields({
          userId,
          threadId,
          inProject: !!state.project,
          known: page,
          findings: (args.funde ?? []).map(({ feld, wert, chat }) => ({
            field: feld,
            value: wert,
            threadId: chat,
          })),
        });
        // A link page has no address, so a tick there would change nothing.
        const suggestions =
          args.form === 'card' ? suggested : suggested.filter(({ field }) => field !== 'anschrift');
        // Named design: an unticked detail of some other page is no reason to ask again.
        const worthAsking = suggestions.some(
          ({ preselected, origin }) => preselected || origin.kind === 'chat'
        );
        if (args.design && !worthAsking) return null;

        const proposal = siteFormProposalSchema.parse({
          kind: args.form,
          // „Kacheln“ draws no articles, so it is no answer to a page that is about them.
          designs: fittingDesigns(args.form, page, args.design).filter(
            (design) => design !== 'kacheln' || !args.artikel_aus
          ),
          page,
          suggestions,
        });
        await emitToolConfirmAction(
          ctx.sse,
          {
            actionId: newActionId(),
            type: 'create_site_form',
            threadId,
            userId,
            preview: input.name,
            title: 'Design wählen',
            createdAt: Date.now(),
            payload: {
              proposal,
              subdomain: input.subdomain,
              groupId,
              ...(args.artikel_aus ? { postsFrom: args.artikel_aus } : {}),
            },
          },
          [],
          'Verwerfen',
          { extra: { siteForm: proposal }, ttlSeconds: CARD_TTL_SECONDS }
        );
        const note = `Nichts ist angelegt. Die Person sieht ${proposal.designs.length} Designs mit ihren Angaben und wählt eines; erst dann entsteht die Seite.`;
        groundNote(sourceRegistry, 'Design wählen', note);
        return awaitingConfirmation(note, { status: 'wartet_auf_auswahl' });
      };

      try {
        // Without a card to show (MCP, older apps) the page is created at once.
        const cardThread =
          ctx.threadId &&
          state.confirmMode !== 'mcp' &&
          ctx.sse.rendersConfirmAction('create_site_form')
            ? ctx.threadId
            : null;
        if (cardThread) {
          const answer = await propose(cardThread);
          if (answer) return answer;
        }

        const created = await createFormatSite(userId, input);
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
          ...(!cardThread && args.funde?.length
            ? [
                `Nicht übernommen: Funde aus früheren Chats (${args.funde.map(({ feld }) => feld).join(', ')}). Nenn sie der Person und trag sie erst nach ihrem Ja mit site_bearbeiten ein.`,
              ]
            : []),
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
        // The refusal of a card is the model's to read.
        if (err instanceof EndgueltigerWerkzeugFehler) throw err;
        log.warn(`[site-form-create] failed: ${err instanceof Error ? err.message : String(err)}`);
        return { error: 'Die Seite konnte gerade nicht angelegt werden. Nichts ist angelegt.' };
      }
    },
  });
}
