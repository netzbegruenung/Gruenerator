/**
 * „Per Mail senden“ (#6490): renders a sharepic on the server and mails one
 * PNG per page to the signed-in person's OWN address.
 *
 * The recipient is never taken from the request: an action that mails any
 * address from our domain would be a spam relay. Auth and the per-person
 * limit (`sharepic_mail`, Redis, across cluster workers) sit at the prefix in
 * routes.ts.
 */
import { sharepicMailContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';
import { type Application } from 'express';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import {
  CanvasRenderFailedError,
  CanvasRenderUnavailableError,
  isCanvasRenderConfigured,
  renderCanvasDocument,
  renderCreatorSharepic,
} from '../../services/canvasRender/canvasRenderService.js';
import { isEmailConfigured, sendEmail } from '../../services/email/index.js';
import { baseLayout, escapeHtml } from '../../services/email/templates.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('sharepicMailContractRouter');

/** Well below what SMTP relays accept once base64 adds a third. */
export const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;

const s = initServer();

function fail<S extends 400 | 404 | 413 | 500 | 502 | 503>(status: S, error: string) {
  return { status, body: { success: false as const, error } };
}

async function ownAddress(userId: string): Promise<{ email: string; name: string | null } | null> {
  const rows = (await getPostgresInstance().query(
    `SELECT email, display_name FROM profiles WHERE id = $1`,
    [userId]
  )) as Array<{ email: string | null; display_name: string | null }>;
  const email = rows[0]?.email?.trim();
  return email ? { email, name: rows[0]?.display_name ?? null } : null;
}

function renderMail(name: string | null, imageCount: number, title: string | null) {
  const greeting = name ? `Hallo ${name},` : 'Hallo,';
  const what = imageCount === 1 ? 'dein Sharepic' : `dein Sharepic mit ${imageCount} Seiten`;
  const attached =
    imageCount === 1 ? 'Es hängt als PNG an dieser Mail.' : 'Jede Seite hängt als eigene PNG an.';
  const heading = title ? `„${title}“` : 'Dein Sharepic';
  const html = baseLayout(`
    <h2 style="margin:0 0 12px;font-size:20px;color:#111;">${escapeHtml(heading)}</h2>
    <p style="margin:0 0 12px;color:#111;">${escapeHtml(greeting)}</p>
    <p style="margin:0 0 12px;color:#111;">hier ist ${escapeHtml(what)} aus dem Grünerator. ${escapeHtml(attached)}</p>
    <p style="margin:0;color:#555;font-size:13px;">Du hast diese Mail selbst über „Per Mail senden“ angefordert.</p>`);
  const text = [
    greeting,
    '',
    `hier ist ${what} aus dem Grünerator. ${attached}`,
    '',
    'Du hast diese Mail selbst über „Per Mail senden“ angefordert.',
  ].join('\n');
  return { html, text, subject: title ? `Dein Sharepic: ${title}` : 'Dein Sharepic' };
}

export const sharepicMailContractRouter = s.router(sharepicMailContract, {
  send: async (args) => {
    const user = getAuthedUser(args.req);
    const { body } = args;
    try {
      if (!isEmailConfigured() || !isCanvasRenderConfigured()) {
        return fail(503, 'Per Mail senden ist auf diesem Server gerade nicht verfügbar.');
      }
      const recipient = await ownAddress(user.id);
      if (!recipient) {
        return fail(400, 'Für dein Konto ist keine E-Mail-Adresse hinterlegt.');
      }

      let images: Buffer[];
      if (body.source === 'canvas') {
        const rendered = await renderCanvasDocument(body.canvasId, user.id);
        if (!rendered) return fail(404, 'Dieses Design wurde nicht gefunden.');
        images = rendered;
      } else {
        images = await renderCreatorSharepic(body.props, user.id);
      }
      const bytes = images.reduce((sum, image) => sum + image.length, 0);
      if (bytes > MAX_ATTACHMENT_BYTES) {
        return fail(413, 'Das Sharepic ist zu groß für eine Mail. Lade es stattdessen herunter.');
      }

      const title = body.source === 'creator' ? (body.label?.trim() ?? null) || null : null;
      const mail = renderMail(recipient.name, images.length, title);
      const sent = await sendEmail({
        to: recipient.email,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        attachments: images.map((content, index) => ({
          filename: images.length === 1 ? 'sharepic.png' : `sharepic-${index + 1}.png`,
          content,
          contentType: 'image/png',
        })),
      });
      log.info(
        `sharepic mail user=${user.id} source=${body.source} images=${images.length} bytes=${bytes} sent=${sent}`
      );
      if (!sent) return fail(502, 'Die Mail konnte nicht verschickt werden.');

      return {
        status: 200 as const,
        body: { success: true as const, sentTo: recipient.email, images: images.length },
      };
    } catch (err) {
      if (err instanceof CanvasRenderUnavailableError) {
        log.warn(`sharepic mail: renderer unavailable: ${err.message}`);
        return fail(503, 'Der Bild-Dienst ist gerade ausgelastet. Versuch es gleich noch einmal.');
      }
      if (err instanceof CanvasRenderFailedError) {
        log.warn(`sharepic mail: render failed: ${err.message}`);
        return fail(502, 'Das Sharepic ließ sich nicht zeichnen.');
      }
      log.error('sharepic mail failed:', err);
      return fail(500, 'Per Mail senden ist fehlgeschlagen.');
    }
  },
});

export function mountSharepicMailContractRouter(app: Application): void {
  createExpressEndpoints(sharepicMailContract, sharepicMailContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'sharepicMailContract'),
  });
}
