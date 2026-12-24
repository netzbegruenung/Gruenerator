/**
 * Presentation export routes (binary downloads sit outside the ts-rest AI
 * contract). Mounted under /api/presentations, which already applies requireAuth.
 */

import express, { type Response, type Router } from 'express';

import { CURRENT_PRODUCT } from '../../config/product.js';
import { extractLocaleFromRequest } from '../../services/localization/index.js';
import { loadPresentationState } from '../../services/presentations/PresentationGenerationService.js';
import { createLogger } from '../../utils/logger.js';

import {
  contentDispositionAttachment,
  exportPresentationToPptx,
} from './presentationPptxExport.js';

import type { AuthenticatedRequest } from '../../middleware/types.js';

const log = createLogger('PresentationExport');
const router: Router = express.Router();

router.post('/:id/export/pptx', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const idParam = req.params.id;
  const id = Array.isArray(idParam) ? idParam[0] : idParam;
  try {
    const state = await loadPresentationState(id, userId);
    if (!state) {
      res.status(404).json({ error: 'Präsentation nicht gefunden' });
      return;
    }
    const buffer = await exportPresentationToPptx(state.slides, state.title, state.accentColor, {
      // Legacy decks without a stamped brand export in the requester's CI.
      brand:
        state.brand ??
        (CURRENT_PRODUCT.partyMembership ? null : 'neutral') ??
        req.user?.locale ??
        (extractLocaleFromRequest(req) === 'de-AT' ? 'de-AT' : null),
      showLogo: state.showLogo,
    });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    );
    res.setHeader('Content-Disposition', contentDispositionAttachment(state.title));
    res.send(buffer);
  } catch (err) {
    log.error('[Presentations] PPTX export failed:', err);
    res.status(500).json({ error: 'PPTX-Export fehlgeschlagen' });
  }
});

export default router;
