/**
 * Eigenes Profilbild: hochladen, entfernen und unter einer festen URL je Person
 * ausliefern. Ohne eigenes Bild leitet die URL auf den Friend weiter, so dass
 * jede Stelle, die eine User-ID kennt, dieselbe Adresse benutzen kann.
 *
 * Zwei Router, beide unter `/api/users` (routes.ts): `default` mit Upload und
 * Entfernen hinter requireAuth, `publicAvatarRouter` ohne Anmeldung. Das Bild
 * ist bewusst über die (nicht ratbare) Profil-UUID öffentlich: `<img>` schickt
 * in Desktop-App und App keinen Bearer-Token mit, mit Login-Pflicht sähen
 * andere dort nur den Friend.
 */
import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';

import {
  PROFILE_AVATAR_MAX_BYTES,
  PROFILE_AVATAR_MIME_TYPES,
  removeProfileAvatarImage,
  resolveProfileAvatar,
  saveProfileAvatarImage,
} from '../../services/user/profileAvatarImage.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('user-avatar');
const router = Router();
export const publicAvatarRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  defParamCharset: 'utf8',
  limits: { fileSize: PROFILE_AVATAR_MAX_BYTES },
  fileFilter: (_req, file, cb) => {
    cb(null, PROFILE_AVATAR_MIME_TYPES.includes(file.mimetype));
  },
});

// Nur die Form, die Postgres als uuid annimmt — nicht `z.uuid()`: das verlangt
// eine RFC-Version und lehnt die feste Bot-ID `00000000-…-000000000010` ab.
const userIdParam = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

router.post('/me/avatar', (req: Request, res: Response) => {
  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ success: false, error: 'Nicht angemeldet' });
    return;
  }
  upload.single('avatar')(req, res, (err: unknown) => {
    if (err) {
      const tooLarge = (err as { code?: string }).code === 'LIMIT_FILE_SIZE';
      res.status(400).json({
        success: false,
        error: tooLarge ? 'Das Bild ist größer als 5 MB.' : 'Das Bild konnte nicht gelesen werden.',
      });
      return;
    }
    if (!req.file) {
      res
        .status(400)
        .json({ success: false, error: 'Bitte ein PNG-, JPG-, WebP- oder GIF-Bild wählen.' });
      return;
    }
    saveProfileAvatarImage(userId, req.file.buffer)
      .then((avatarImage) => res.json({ success: true, avatar_image: avatarImage }))
      .catch((error: unknown) => {
        log.error(`Upload failed: ${(error as Error).message}`);
        res
          .status(400)
          .json({ success: false, error: 'Das Bild konnte nicht verarbeitet werden.' });
      });
  });
});

router.delete('/me/avatar', async (req: Request, res: Response) => {
  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ success: false, error: 'Nicht angemeldet' });
    return;
  }
  try {
    await removeProfileAvatarImage(userId);
    res.json({ success: true });
  } catch (error) {
    log.error(`Remove failed: ${(error as Error).message}`);
    res.status(500).json({ success: false, error: 'Das Profilbild konnte nicht entfernt werden.' });
  }
});

publicAvatarRouter.get(
  '/:userId/avatar',
  async (req: Request<{ userId: string }>, res: Response) => {
    const parsed = userIdParam.safeParse(req.params.userId);
    if (!parsed.success) {
      res.status(404).end();
      return;
    }
    try {
      const source = await resolveProfileAvatar(parsed.data);
      // Kurz cachen: ein Wechsel soll bei anderen nach Minuten ankommen, die eigene
      // Ansicht hängt `?v=<Dateiname>` an und sieht ihn sofort.
      res.setHeader('Cache-Control', 'public, max-age=300');
      if (source.kind === 'friend') {
        res.redirect(302, source.url);
        return;
      }
      res.setHeader('Content-Type', 'image/webp');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.sendFile(source.path);
    } catch (error) {
      log.error(`Serve failed: ${(error as Error).message}`);
      res.status(500).end();
    }
  }
);

export default router;
