/** `site_anlegen`: a new website from a description, for the chat and MCP. */
import { siteHeroLayoutSchema } from '@gruenerator/contracts';
import { tool, type Tool } from 'ai';
import { z } from 'zod';

import { createGeneratedSite } from '../../../services/sites/generation/createGeneratedSite.js';
import { createLogger } from '../../../utils/logger.js';

import {
  NO_SESSION,
  groundNote,
  refuseForbiddenAction,
  requireUserId,
  type PersonalToolCtx,
} from './personalDataTools.js';
import { editorPath } from './siteTools.js';

const log = createLogger('siteCreateTool');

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
