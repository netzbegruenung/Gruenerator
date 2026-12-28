/** `site_anlegen`: a new website from a description, for the chat and MCP. */
import { siteHeroLayoutSchema, WEBSITE_DESCRIPTION_MAX } from '@gruenerator/contracts';
import { tool, type Tool } from 'ai';
import { z } from 'zod';

import { getSharedMediaService } from '../../../services/sharedMediaService.js';
import { createGeneratedSite } from '../../../services/sites/generation/createGeneratedSite.js';
import { resolveSiteImage } from '../../../services/sites/siteImages.js';
import { createLogger } from '../../../utils/logger.js';
import {
  getThreadAttachments,
  getThreadImageData,
} from '../services/attachmentPersistenceService.js';

import {
  NO_SESSION,
  groundNote,
  refuseForbiddenAction,
  requireUserId,
  type PersonalToolCtx,
} from './personalDataTools.js';
import { editorPath } from './siteTools.js';

const log = createLogger('siteCreateTool');

const LIBRARY_REF = /^(mediathek|sharepic):/;

/** The photo of this message, else the latest one attached earlier in the thread. */
async function attachedPhoto({ state, threadId }: PersonalToolCtx, userId: string) {
  const current = state.imageAttachments?.[0];
  if (current) return { name: current.name, mimeType: current.type, data: current.data };
  if (!threadId) return null;
  const earlier = (await getThreadAttachments(threadId))
    .filter((a) => a.isImage && a.hasFileData)
    .at(-1);
  return earlier ? getThreadImageData(threadId, userId, earlier.id) : null;
}

type Portrait = { ok: true; url: () => Promise<string> } | { ok: false; message: string };

/** The portrait `foto` names. An attachment goes into the library only once `url` is called. */
async function portrait(ctx: PersonalToolCtx, userId: string, ref: string): Promise<Portrait> {
  if (ref === 'anhang') {
    const photo = await attachedPhoto(ctx, userId);
    if (!photo) return { ok: false, message: 'Kein Foto in diesem Chat. Nichts ist angelegt.' };
    return {
      ok: true,
      url: async () => {
        const share = await getSharedMediaService().uploadMediaFile(userId, {
          fileBuffer: Buffer.from(photo.data, 'base64'),
          originalFilename: photo.name,
          mimeType: photo.mimeType,
          title: photo.name,
          altText: photo.name,
          uploadSource: 'upload',
        });
        return `/api/share/${share.shareToken}/preview`;
      },
    };
  }
  if (!LIBRARY_REF.test(ref)) {
    return {
      ok: false,
      message: 'Ein Porträt nur als „anhang“ oder „mediathek:<id>“, kein Stockbild',
    };
  }
  const image = await resolveSiteImage(userId, ref);
  return image.ok ? { ok: true, url: async () => image.url } : image;
}

export function makeSiteCreateTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Baut eine neue Website (Sites, grsites.de) aus einer Beschreibung: die Standardseite (eine einzelne Seite, ohne Unterseiten; die ergänzt site_bearbeiten) mit Profil, Über mich, Banner, Themen, Mitmachen und Kontakt, Texte und Stockbilder passend zur Beschreibung. Die Website ist danach ein privater Entwurf; die Person öffnet ihn über den Link im Editor. Veröffentlicht ist noch nichts. Einen Linktree oder eine digitale Visitenkarte legt dieses Werkzeug nicht an, das macht site_form_anlegen.

REGELN:
- "beschreibung" mit allem, was die Person über sich bzw. das Projekt gesagt hat (Name, Ort, Amt, Themen, Ton). Fehlt Wer und Wofür ganz, frag in EINER kurzen Frage danach.
- Liegt ein PDF bei (Flyer, Programm, Lebenslauf), gehört sein Inhalt in "beschreibung"; danach fragst du nicht noch einmal.
- "email" und "telefon" nur, wenn die Person sie in diesem Chat oder im Anhang als Kontakt nennt; sie stehen dann öffentlich auf der Seite.
- "adresse" schlägst du selbst vor: Kleinbuchstaben, Zahlen, Bindestriche, 3 bis 30 Zeichen, meist der Name ("anna-beispiel"). Ist sie vergeben, wird die nächste freie genommen; nenn die Adresse aus dem Ergebnis.
- "foto" nur, wenn die Person ein eigenes Foto für die Website geschickt oder genannt hat: "anhang" für das im Chat angehängte, sonst "mediathek:<id>".
- "kopf" (portrait|vollbild|karte) und "blog" nur, wenn die Person es gewählt hat; ohne Angabe Vollbild und kein Blog.
- In einem Projekt-Chat entsteht die Website im Projekt, wenn die Person dort Admin ist.
- Danach: Link nennen, und dass sie vor dem Veröffentlichen das Impressum im Editor eintragen muss.`,
    inputSchema: z.object({
      beschreibung: z.string().trim().min(10).max(WEBSITE_DESCRIPTION_MAX),
      adresse: z.string().trim().min(3).max(30),
      foto: z
        .string()
        .trim()
        .max(200)
        .optional()
        .describe('„anhang“ oder „mediathek:<id>“; nur ein eigenes Foto der Person'),
      email: z.string().trim().max(200).email().optional(),
      telefon: z.string().trim().max(40).optional(),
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
        const photo = args.foto ? await portrait(ctx, userId, args.foto) : null;
        if (photo && !photo.ok) return { error: photo.message };
        const created = await createGeneratedSite(userId, {
          description: args.beschreibung,
          subdomain: args.adresse.toLowerCase(),
          email: args.email ?? '',
          ...(args.telefon ? { phone: args.telefon } : {}),
          locale: state.userLocale,
          groupId,
          design: { heroLayout: args.kopf ?? 'vollbild', blog: args.blog ? 'cards' : 'none' },
          ...(photo ? { profileImage: photo.url } : {}),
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
