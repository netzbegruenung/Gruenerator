/** A few seconds of a recording for its owner. Gone with „Übernehmen“, at the latest after seven days. */
import { meetingClipQuerySchema } from '@gruenerator/contracts';
import { Router, type Request, type Response } from 'express';

import { cutClip } from '../../services/meetings/meetingAudio.js';
import { mayHear } from '../../services/meetings/meetingRepository.js';
import { reportBackgroundError } from '../../utils/reportBackgroundError.js';

const router = Router();
const GONE = 'Die Aufnahme ist gelöscht. Hören kannst du sie nicht mehr.';

router.get('/:id/audio', async (req: Request, res: Response) => {
  const userId = (req.user as { id?: string } | undefined)?.id;
  if (!userId) return res.status(401).json({ error: 'Authentication required' });
  const range = meetingClipQuerySchema.safeParse(req.query);
  if (!range.success) return res.status(400).json({ error: 'Diese Stelle gibt es nicht.' });
  const id = String(req.params.id);
  if (!(await mayHear(id, userId))) return res.status(404).json({ error: GONE });
  try {
    const clip = await cutClip(id, range.data.from, range.data.to);
    if (!clip) return res.status(404).json({ error: GONE });
    return res.set('Cache-Control', 'private, no-store').type('audio/mpeg').send(clip);
  } catch (error) {
    reportBackgroundError(error, { job: 'meeting-clip', meetingId: id });
    return res.status(502).json({ error: 'Die Stelle lässt sich gerade nicht abspielen.' });
  }
});

export default router;
