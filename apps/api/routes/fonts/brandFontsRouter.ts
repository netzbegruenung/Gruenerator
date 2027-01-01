import { existsSync } from 'node:fs';
import path from 'node:path';

import { brandFontFileSchema } from '@gruenerator/contracts';
import { type Application, type Request, type Response } from 'express';

import { brandFontPath } from '../../services/fonts/brandFonts.js';

/**
 * Brand fonts for web, desktop and app. Public: headings on the login page and
 * on shared links use them too.
 */
function sendBrandFont(req: Request, res: Response): void {
  // Look the name up in the closed list so the path is built from a constant, not from the request.
  const name = brandFontFileSchema.options.find((option) => option === req.params.file);
  const file = name ? brandFontPath(name) : null;
  if (!file || !existsSync(file)) {
    res.status(404).end();
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=604800');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // `root`: in development the intern checkout sits under `.external/` or
  // `.worktrees/`, and without it `send` refuses every path through a dot
  // directory (404). With it only the part below the root is checked.
  res.sendFile(path.basename(file), { root: path.dirname(file) });
}

export function mountBrandFontsRouter(app: Application): void {
  app.get('/api/fonts/:file', sendBrandFont);
}
