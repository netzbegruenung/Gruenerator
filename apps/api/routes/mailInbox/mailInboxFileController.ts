/**
 * `GET /api/mail-inbox/attachments/:id`: an attachment of an own mail, always as
 * a download. Mounted behind the same guards as the contract router (routes.ts).
 */
import { open, type FileHandle } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

import { Router, type Request, type Response } from 'express';

import { safeDownloadName } from '../../services/mailInbox/mailFiles.js';
import { attachmentForDownload } from '../../services/mailInbox/messages.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('mailInboxFile');

const router = Router();

const GONE = 'Diesen Anhang gibt es nicht.';

const errorCode = (error: unknown): unknown => (error as { code?: unknown } | null)?.code ?? null;

/** The name comes from the sender. Percent-encoded, so nothing can break out of the header. */
function contentDisposition(name: string): string {
  const encoded = encodeURIComponent(safeDownloadName(name));
  // encodeURIComponent leaves ' ( ) * alone; none of them may stand in `filename*`.
  const extended = encoded.replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `attachment; filename="${encoded}"; filename*=UTF-8''${extended}`;
}

router.get('/:id', async (req: Request, res: Response) => {
  const userId = (req.user as { id?: string } | undefined)?.id;
  if (!userId) return res.status(401).json({ error: 'Authentication required' });

  let name: string;
  let sizeBytes: number;
  let handle: FileHandle;
  try {
    const file = await attachmentForDownload(userId, String(req.params.id));
    if (!file) return res.status(404).json({ error: GONE });
    ({ name, sizeBytes } = file);
    handle = await open(file.path, 'r');
  } catch (error) {
    // Code only: a file system error names the path.
    if (errorCode(error) === 'ENOENT') return res.status(404).json({ error: GONE });
    log.error('[mailInbox] opening an attachment failed', { errorCode: errorCode(error) });
    return res.status(500).json({ error: 'Der Anhang konnte nicht geladen werden.' });
  }

  res.set({
    // Never the sender's type: an HTML attachment must not render on our origin.
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': contentDisposition(name),
    'Content-Length': String(sizeBytes),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  });
  try {
    // Closes the handle and destroys the response on any failure.
    await pipeline(handle.createReadStream(), res);
  } catch (error) {
    log.warn('[mailInbox] sending an attachment broke off', { errorCode: errorCode(error) });
  }
  return undefined;
});

export default router;
