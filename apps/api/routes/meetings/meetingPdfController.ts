/** The results of a meeting as a PDF, for everybody who may read it. */
import { Router, type Request, type Response } from 'express';

import { extractLocaleFromRequest } from '../../services/localization/index.js';
import { meetingToPdfSpec } from '../../services/meetings/meetingPdf.js';
import { getMeetingForWork } from '../../services/meetings/meetingRepository.js';
import { renderPdf } from '../../services/pdf/pdfRenderer.js';
import { reportBackgroundError } from '../../utils/reportBackgroundError.js';

import { MEETING_GONE } from './meetingGone.js';

const router = Router();

router.get('/:id/pdf', async (req: Request, res: Response) => {
  const userId = (req.user as { id?: string } | undefined)?.id;
  if (!userId) return res.status(401).json({ error: 'Authentication required' });
  const id = String(req.params.id);
  const meeting = await getMeetingForWork(id, userId);
  if (!meeting) return res.status(404).json({ error: MEETING_GONE });
  try {
    const locale = extractLocaleFromRequest(req) === 'de-AT' ? 'de-AT' : 'de-DE';
    const spec = meetingToPdfSpec(meeting.row, locale);
    const { bytes } = await renderPdf(spec, { locale, exportDate: false });
    return res.set('Cache-Control', 'private, no-store').type('application/pdf').send(bytes);
  } catch (error) {
    reportBackgroundError(error, { job: 'meeting-pdf', meetingId: id });
    return res.status(500).json({ error: 'Das PDF konnte nicht erstellt werden.' });
  }
});

export default router;
