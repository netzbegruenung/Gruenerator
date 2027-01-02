/**
 * `GET /api/mail-inbox/attachments/:id`: an attachment of an own mail, always as
 * a download. Mounted behind the same guards as the contract router (routes.ts).
 */
import { open, type FileHandle } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

import { Router, type Request, type Response } from 'express';

import { safeDownloadName } from '../../services/mailInbox/mailFiles.js';
import { attachmentForDownload } from '../../services/mailInbox/messages.js';
import { setContentDisposition } from '../../utils/http/contentDisposition.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('mailInboxFile');

const router = Router();

const GONE = 'Diesen Anhang gibt es nicht.';

const errorCode = (error: unknown): unknown => (error as { code?: unknown } | null)?.code ?? null;

router.get('/:id', async (req: Request, res: Response) => {
  const userId = (req.user as { id?: string } | undefined)?.id;
  if (!userId) return res.status(401).json({ error: 'Authentication required' });

  let name: string;
  let sizeBytes: number;
  let handle: FileHandle;
  try {
    const file = await attachmentForDownload(userId, String(req.params.id));
    if (!file) return res.status(404).json({ error: GONE });
    name = file.name;
    handle = await open(file.path, 'r');
    try {
      sizeBytes = (await handle.stat()).size;
    } catch (error) {
      await handle.close();
      throw error;
    }
  } catch (error) {
    // Code only: a file system error names the path.
    if (errorCode(error) === 'ENOENT') return res.status(404).json({ error: GONE });
    log.error('[mailInbox] opening an attachment failed', { errorCode: errorCode(error) });
    return res.status(500).json({ error: 'Der Anhang konnte nicht geladen werden.' });
  }

  res.set({
    // Never the sender's type: an HTML attachment must not render on our origin.
    'Content-Type': 'application/octet-stream',
    'Content-Length': String(sizeBytes),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  });
  setContentDisposition(res, safeDownloadName(name));
  try {
    // Closes the handle and destroys the response on any failure.
    await pipeline(handle.createReadStream(), res);
  } catch (error) {
    log.warn('[mailInbox] sending an attachment broke off', { errorCode: errorCode(error) });
  }
  return undefined;
});

export default router;
