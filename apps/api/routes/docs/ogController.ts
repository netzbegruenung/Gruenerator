import { Router, type Request, type Response } from 'express';

import { env } from '../../config/env.js';
import { CURRENT_PRODUCT } from '../../config/product.js';
import { loadDocPreview } from '../../services/linkPreview/docPreview.js';
import { previewDescription } from '../../services/linkPreview/previewTags.js';

const router = Router();
const WEB_BASE_URL = env.WEB_BASE_URL || 'https://www.gruenerator.de';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const FALLBACK_DESCRIPTION = CURRENT_PRODUCT.partyMembership
  ? 'KI-Assistent für grüne Politik'
  : 'KI-Assistent für Vereine und Verbände';

function buildOgHtml(title: string, description: string, url: string, imageUrl: string): string {
  const safeTitle = escapeHtml(title);
  const safeDesc = escapeHtml(description);

  return `<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <meta name="description" content="${safeDesc}" />
  <meta property="og:title" content="${safeTitle}" />
  <meta property="og:description" content="${safeDesc}" />
  <meta property="og:image" content="${escapeHtml(imageUrl)}" />
  <meta property="og:url" content="${escapeHtml(url)}" />
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="${CURRENT_PRODUCT.name}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${safeTitle}" />
  <meta name="twitter:description" content="${safeDesc}" />
  <meta name="twitter:image" content="${escapeHtml(imageUrl)}" />
</head>
<body></body>
</html>`;
}

/**
 * @route   GET /api/og/docs/:id
 * @desc    Return minimal HTML with OG meta tags for social crawler link previews.
 *          Superseded by /api/preview/page (routes/preview/previewPageRouter.ts);
 *          stays until no deployed nginx rewrites crawlers here any more.
 * @access  Public (only hit by crawlers routed via nginx)
 */
router.get('/:id', async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;

    const doc = await loadDocPreview(id);

    if (!doc) {
      const fallbackHtml = buildOgHtml(
        CURRENT_PRODUCT.name,
        FALLBACK_DESCRIPTION,
        `${WEB_BASE_URL}/office/${encodeURIComponent(id)}`,
        `${WEB_BASE_URL}/og-image.png`
      );
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      return res.send(fallbackHtml);
    }

    const html = buildOgHtml(
      doc.title,
      previewDescription(doc.description),
      `${WEB_BASE_URL}/office/${encodeURIComponent(id)}`,
      `${WEB_BASE_URL}/og-image.png`
    );

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.send(html);
  } catch (error) {
    console.error('[OG] Error generating OG page for docs:', error);
    const fallbackHtml = buildOgHtml(
      CURRENT_PRODUCT.name,
      FALLBACK_DESCRIPTION,
      WEB_BASE_URL,
      `${WEB_BASE_URL}/og-image.png`
    );
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(fallbackHtml);
  }
});

export default router;
