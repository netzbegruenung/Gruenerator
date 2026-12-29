import { Router, type Request, type Response } from 'express';
import { z } from 'zod';

import { requireAuth } from '../../middleware/authMiddleware.js';
import { validateBody, type TypedRequest } from '../../middleware/validateBody.js';
import NextcloudApiClient, {
  type ConnectionTestResult,
  type ShareAccess,
} from '../../services/api-clients/nextcloudApiClient.js';
import { permissionsAllowWriting } from '../../services/files/nextcloudShareWriter.js';
import { disconnectShareLink, restoreShareLink } from '../../services/files/wolkeDisconnect.js';
import { toUserFacingMessage } from '../../utils/errors/index.js';
import { NextcloudShareManager } from '../../utils/integrations/nextcloud/index.js';
import { toPublicShareLink } from '../../utils/integrations/nextcloud/linkCodec.js';
import { createLogger } from '../../utils/logger.js';
import { productText } from '../../utils/productText.js';

import type { ShareLinkUpdates } from '../../utils/integrations/nextcloud/types.js';

const log = createLogger('nextcloud');

const saveShareLinkSchema = z.object({
  shareLink: z.string().url(),
  label: z.string().nullish(),
  baseUrl: z.string().nullish(),
  shareToken: z.string().nullish(),
  /** Passwort einer geschützten Freigabe. Wird nur verschlüsselt abgelegt. */
  password: z.string().max(512).nullish(),
});

/**
 * Entweder ein neuer Link (mit optionalem Passwort aus dem Formular) oder eine
 * gespeicherte Verbindung per Id: deren Passwort kennt nur der Server, ein
 * Test über die URL allein meldete eine geschützte Freigabe als
 * `password_required`.
 */
const testConnectionSchema = z.union([
  z.object({
    shareLink: z.string().url(),
    password: z.string().max(512).nullish(),
  }),
  z.object({ shareLinkId: z.string().min(1) }),
]);

const updateShareLinkSchema = z.object({
  label: z.string().nullish(),
  is_active: z.boolean().nullish(),
  /** Darf ein MCP-Client (Claude, ChatGPT …) diese Freigabe lesen? */
  mcp_enabled: z.boolean().nullish(),
  /**
   * Darf der Grünerator hier ablegen, umbenennen und verschieben? Einschalten
   * geht nur, wenn Nextcloud die Freigabe als bearbeitbar meldet.
   */
  write_enabled: z.boolean().nullish(),
  /** Ein String setzt das Passwort, `null` entfernt es, fehlend lässt es stehen. */
  password: z.string().max(512).nullable().optional(),
});

/** Ein neuer Link für eine bestehende Verbindung; sein Passwort gilt mit ihm. */
const renewShareLinkSchema = z.object({
  shareLink: z.string().url(),
  password: z.string().max(512).nullish(),
});

type RenewShareLinkBody = z.infer<typeof renewShareLinkSchema>;
type SaveShareLinkBody = z.infer<typeof saveShareLinkSchema>;
type TestConnectionBody = z.infer<typeof testConnectionSchema>;
type UpdateShareLinkBody = z.infer<typeof updateShareLinkSchema>;

/**
 * Das Testergebnis für den Client: statt der Rechtebuchstaben, ob der Link
 * Ablegen erlaubt. `canWrite: null` heißt, der Server sagt es nicht.
 */
type PublicTestResult = Omit<ConnectionTestResult, 'permissions'> & { canWrite?: boolean | null };

function toPublicTestResult({ permissions, ...result }: ConnectionTestResult): PublicTestResult {
  return result.success
    ? { ...result, canWrite: permissions ? permissionsAllowWriting(permissions) : null }
    : result;
}

/**
 * Wirft der Client-Bau (Format/SSRF), ist das ein unbrauchbarer LINK, kein
 * Serverfehler — ohne errorCode fiele die Oberfläche in den nichtssagenden
 * unknown-Zweig.
 */
async function testShare(access: ShareAccess): Promise<PublicTestResult> {
  let client: NextcloudApiClient;
  try {
    client = await NextcloudApiClient.create(access);
  } catch (error) {
    const err = error as Error;
    log.warn('[NextcloudApi] Share link rejected before test', { error: err.message });
    return { success: false, message: toUserFacingMessage(err), errorCode: 'invalid_link' };
  }
  return toPublicTestResult(await client.testConnection());
}

/**
 * Meldet Nextcloud an der Wurzel der Freigabe Anlegen, Umbenennen und
 * Verschieben (`oc:permissions` mit C, K, N, V)? Sonst ist der Haken eine
 * Zusage, die jeder Schreibversuch bricht. `null` heißt: passt.
 *
 * Nicht lesbare Rechte (keine Antwort, Feld fehlt) lassen den Haken ebenfalls
 * aus, sagen aber nicht „erlaubt kein Bearbeiten": das wäre geraten.
 */
async function checkShareWritable(
  userId: string,
  shareLinkId: string
): Promise<{
  status: 400 | 502;
  body: {
    error: string;
    code: 'no_write_permission' | 'permissions_unreadable';
    message: string;
  };
} | null> {
  const links = await NextcloudShareManager.getShareLinks(userId);
  const link = links.find((l) => l.id === shareLinkId);
  if (!link) return null; // updateShareLink meldet das fehlende Ziel selbst (404).
  let permissions: string | null = null;
  try {
    const client = await NextcloudApiClient.create({
      shareLink: link.share_link,
      password: link.password,
    });
    permissions = await client.readRootPermissions();
  } catch (err) {
    log.warn('[NextcloudApi] reading share permissions failed', { error: (err as Error).message });
  }
  if (permissions === null) {
    return {
      status: 502,
      body: {
        error: 'Share permissions unreadable',
        code: 'permissions_unreadable',
        message:
          'Die Rechte dieser Freigabe ließen sich nicht abfragen. Teste die Verbindung oder versuche es später noch einmal.',
      },
    };
  }
  if (permissionsAllowWriting(permissions)) return null;
  return {
    status: 400,
    body: {
      error: 'Share is not editable',
      code: 'no_write_permission',
      message:
        'Diese Freigabe erlaubt kein Bearbeiten. Teile den Ordner in Nextcloud mit „Bearbeiten erlauben“ und verbinde den neuen Link.',
    },
  };
}

const router: Router = Router();

router.use(requireAuth);

/**
 * Get Nextcloud integration status
 * GET /api/nextcloud/status
 */
router.get('/status', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    log.debug('[NextcloudApi] Getting Nextcloud status', { userId });

    const shareLinks = await NextcloudShareManager.getShareLinks(userId);
    const stats = await NextcloudShareManager.getUsageStats(userId);

    res.json({
      connected: shareLinks.length > 0,
      shareLinks: shareLinks.map(toPublicShareLink),
      stats,
    });
  } catch (error) {
    const err = error as Error;
    log.error('[NextcloudApi] Error getting Nextcloud status', { error: err.message });
    res.status(500).json({
      error: 'Failed to get Nextcloud status',
      message: toUserFacingMessage(err),
    });
  }
});

/**
 * Get user's Nextcloud share links
 * GET /api/nextcloud/share-links
 */
router.get('/share-links', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    log.debug('[NextcloudApi] Getting share links', { userId });

    const shareLinks = await NextcloudShareManager.getShareLinks(userId);

    res.json({
      success: true,
      shareLinks: shareLinks.map(toPublicShareLink),
    });
  } catch (error) {
    const err = error as Error;
    log.error('[NextcloudApi] Error getting share links', { error: err.message });
    res.status(500).json({
      error: 'Failed to get share links',
      message: toUserFacingMessage(err),
    });
  }
});

/**
 * List Wolke share links that other users shared into the caller's groups.
 * GET /api/nextcloud/share-links/shared-with-me
 *
 * Sibling route rather than a new field on GET /share-links so existing
 * consumers of that response keep their shape.
 */
router.get('/share-links/shared-with-me', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const sharedWithMe = await NextcloudShareManager.listLinksSharedWithUser(userId);

    // Links anderer Personen: deren Passwort bleibt auf dem Server.
    res.json({
      success: true,
      sharedWithMe: sharedWithMe.map((entry) => ({
        ...entry,
        link: toPublicShareLink(entry.link),
      })),
    });
  } catch (error) {
    const err = error as Error;
    log.error('[NextcloudApi] Error listing shared-with-me links', { error: err.message });
    res.status(500).json({
      error: 'Failed to list shared share links',
      message: toUserFacingMessage(err),
    });
  }
});

/**
 * List the groups that one of the caller's own share links is currently shared with.
 * GET /api/nextcloud/share-links/:id/groups
 */
router.get(
  '/share-links/:id/groups',
  async (req: Request<{ id: string }>, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const shareLinkId = req.params.id;
      if (!shareLinkId) {
        res.status(400).json({ error: 'Share link ID is required' });
        return;
      }

      // Confirms the link belongs to this user before exposing share metadata.
      try {
        await NextcloudShareManager.getShareLinkById(userId, shareLinkId);
      } catch {
        res.status(404).json({ error: 'Share link not found' });
        return;
      }

      const groups = await NextcloudShareManager.listGroupSharesForLink(userId, shareLinkId);

      res.json({
        success: true,
        groups,
      });
    } catch (error) {
      const err = error as Error;
      log.error('[NextcloudApi] Error listing groups for share link', { error: err.message });
      res.status(500).json({
        error: 'Failed to list groups for share link',
        message: toUserFacingMessage(err),
      });
    }
  }
);

/**
 * Save a new Nextcloud share link
 * POST /api/nextcloud/share-links
 */
router.post(
  '/share-links',
  validateBody(saveShareLinkSchema),
  async (req: TypedRequest<SaveShareLinkBody>, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const { shareLink, label, baseUrl, shareToken } = req.body;
      const password = req.body.password || null;

      log.debug('[NextcloudApi] Saving new share link', { userId, label });

      if (!shareLink) {
        res.status(400).json({ error: 'Share link is required' });
        return;
      }

      const validation = NextcloudShareManager.validateShareLink(shareLink);
      if (!validation.isValid) {
        res.status(400).json({
          error: 'Invalid share link',
          message: validation.error,
        });
        return;
      }

      const finalBaseUrl = baseUrl || validation.baseUrl;
      const finalShareToken = shareToken || validation.shareToken;

      // Der volle Typ, nicht `{success, message}`: die schmalere Annotation
      // strippte den `errorCode`, den das Frontend für die deutsche
      // Fehlerdeutung braucht — der Wert war längst da.
      let connectionTest: ConnectionTestResult;
      try {
        const client = await NextcloudApiClient.create({ shareLink, password });
        connectionTest = await client.testConnection();
      } catch (testError) {
        const testErr = testError as Error;
        log.warn('[NextcloudApi] Connection test failed for new share link', {
          error: testErr.message,
        });
        connectionTest = {
          success: false,
          message: testErr.message,
          errorCode: 'invalid_link',
        };
      }

      // Ein fehlgeschlagener Test speichert trotzdem (vorübergehend
      // unerreichbar ist kein Grund, den Link zu verwerfen) — ein Link auf
      // eine einzelne Datei aber ist ein Versehen beim Teilen und wird nie
      // ein brauchbarer Ordner. Gar nicht erst anlegen statt später löschen.
      if (connectionTest.errorCode === 'file_share') {
        res.status(400).json({
          error: 'File share link',
          errorCode: 'file_share',
          message: productText(
            'Das ist ein Link auf eine einzelne Datei, nicht auf einen Ordner. Teile in der Wolke den Ordner, in dem die Datei liegt, und füge dessen Link ein.'
          ),
        });
        return;
      }

      // Ebenso eine geschützte Freigabe ohne passendes Passwort: das ist
      // keine vorübergehende Störung, gespeichert wäre ein Link, der nie liest.
      if (connectionTest.errorCode === 'password_required') {
        res.status(400).json({
          error: 'Password required',
          errorCode: 'password_required',
          message: password
            ? productText('Das Passwort stimmt nicht. Prüfe es in der Wolke unter „Teilen".')
            : 'Dieser Ordner ist mit einem Passwort geschützt. Gib das Passwort der Freigabe ein.',
        });
        return;
      }

      const savedLink = await NextcloudShareManager.saveShareLink(
        userId,
        shareLink,
        label || '',
        finalBaseUrl || '',
        finalShareToken || '',
        password
      );

      res.status(201).json({
        success: true,
        shareLink: toPublicShareLink(savedLink),
        connectionTest: toPublicTestResult(connectionTest),
      });
    } catch (error) {
      const err = error as Error;
      log.error('[NextcloudApi] Error saving share link', { error: err.message });

      if (err.message.includes('already saved')) {
        res.status(409).json({
          error: 'Share link already exists',
          message: productText('Dieser Wolke-Link ist schon gespeichert.'),
        });
        return;
      }

      res.status(500).json({
        error: 'Failed to save share link',
        message: toUserFacingMessage(err),
      });
    }
  }
);

/**
 * Delete a Nextcloud share link
 * DELETE /api/nextcloud/share-links/:id
 */
router.delete(
  '/share-links/:id',
  async (req: Request<{ id: string }>, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const shareLinkId = req.params.id;

      log.debug('[NextcloudApi] Deleting share link', { userId, shareLinkId });

      if (!shareLinkId) {
        res.status(400).json({ error: 'Share link ID is required' });
        return;
      }

      const { undoable } = await disconnectShareLink(userId, shareLinkId);

      res.json({ success: true, deletedId: shareLinkId, undoable });
    } catch (error) {
      const err = error as Error;
      log.error('[NextcloudApi] Error deleting share link', { error: err.message });

      if (err.message.includes('not found') || err.message.includes('no permission')) {
        res.status(404).json({
          error: 'Share link not found',
          message: toUserFacingMessage(err),
        });
        return;
      }

      res.status(500).json({
        error: 'Failed to delete share link',
        message: toUserFacingMessage(err),
      });
    }
  }
);

/**
 * Undo a disconnect: the connection comes back with its settings, password and
 * project shares.
 * POST /api/nextcloud/share-links/:id/restore
 */
router.post(
  '/share-links/:id/restore',
  async (req: Request<{ id: string }>, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const restored = await restoreShareLink(userId, req.params.id);
      if (!restored) {
        res.status(410).json({
          error: 'Undo expired',
          message: 'Das lässt sich nicht mehr rückgängig machen. Verbinde den Ordner neu.',
        });
        return;
      }

      res.json({ success: true, shareLink: toPublicShareLink(restored) });
    } catch (error) {
      const err = error as Error;
      log.error('[NextcloudApi] Error restoring share link', { error: err.message });

      if (err.message.includes('already saved')) {
        res.status(409).json({
          error: 'Share link already exists',
          message: 'Dieser Ordner ist schon wieder verbunden.',
        });
        return;
      }

      res.status(500).json({
        error: 'Failed to restore share link',
        message: toUserFacingMessage(err),
      });
    }
  }
);

/**
 * Replace the link of a connection, keeping name, rights and projects. Unlike
 * saving a new one, a link that doesn't read is refused: the old entry would
 * be gone and the folder still not reachable.
 * POST /api/nextcloud/share-links/:id/renew
 */
router.post(
  '/share-links/:id/renew',
  validateBody(renewShareLinkSchema),
  async (req: TypedRequest<RenewShareLinkBody, { id: string }>, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const shareLink = req.body.shareLink.trim();
      const password = req.body.password || null;

      const validation = NextcloudShareManager.validateShareLink(shareLink);
      if (!validation.isValid) {
        res.status(400).json({
          error: 'Invalid share link',
          errorCode: 'invalid_link',
          message: productText('Das ist kein Freigabe-Link aus der Wolke.'),
        });
        return;
      }

      const test = await testShare({ shareLink, password });
      if (!test.success) {
        res.status(400).json({
          error: 'Share link not readable',
          errorCode: test.errorCode ?? 'unknown',
          message: productText(
            'Mit diesem Link lässt sich der Ordner nicht lesen. Prüfe ihn in der Wolke.'
          ),
        });
        return;
      }

      const { link, writeRevoked } = await NextcloudShareManager.renewShareLink(
        userId,
        req.params.id,
        {
          share_link: shareLink,
          base_url: validation.baseUrl ?? null,
          share_token: validation.shareToken ?? null,
          password,
          // Nicht lesbare Rechte lassen das Ablegen aus, wie in checkShareWritable.
          canWrite: test.canWrite === true,
        }
      );

      res.json({
        success: true,
        shareLink: toPublicShareLink(link),
        writeRevoked,
        canWrite: test.canWrite ?? null,
      });
    } catch (error) {
      const err = error as Error;
      log.error('[NextcloudApi] Error renewing share link', { error: err.message });

      if (err.message.includes('already saved')) {
        res.status(409).json({
          error: 'Share link already exists',
          message: productText(
            'Dieser Wolke-Link gehört schon zu einem anderen verbundenen Ordner.'
          ),
        });
        return;
      }
      if (err.message.includes('not found')) {
        res.status(404).json({ error: 'Share link not found', message: toUserFacingMessage(err) });
        return;
      }

      res.status(500).json({
        error: 'Failed to renew share link',
        message: toUserFacingMessage(err),
      });
    }
  }
);

/**
 * Test connection to a Nextcloud share
 * POST /api/nextcloud/test-connection
 */
router.post(
  '/test-connection',
  validateBody(testConnectionSchema),
  async (req: TypedRequest<TestConnectionBody>, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      let shareLink: string;
      let password: string | null;
      if ('shareLinkId' in req.body) {
        const saved = await NextcloudShareManager.findAccessibleShareLink(
          userId,
          req.body.shareLinkId
        );
        if (!saved) {
          res.status(404).json({ error: 'Share link not found' });
          return;
        }
        shareLink = saved.share_link;
        password = saved.password;
      } else {
        shareLink = req.body.shareLink;
        password = req.body.password || null;
      }

      log.debug('[NextcloudApi] Testing Nextcloud connection', { userId });

      const validation = NextcloudShareManager.validateShareLink(shareLink);
      if (!validation.isValid) {
        res.status(400).json({
          error: 'Invalid share link',
          message: validation.error,
        });
        return;
      }

      res.json(await testShare({ shareLink, password }));
    } catch (error) {
      const err = error as Error;
      log.error('[NextcloudApi] Error testing connection', { error: err.message });
      res.status(500).json({
        success: false,
        message: toUserFacingMessage(err),
        errorCode: 'unknown',
      } satisfies ConnectionTestResult);
    }
  }
);

/**
 * Update share link
 * PUT /api/nextcloud/share-links/:id
 */
router.put(
  '/share-links/:id',
  validateBody(updateShareLinkSchema),
  async (req: TypedRequest<UpdateShareLinkBody, { id: string }>, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const shareLinkId = req.params.id;
      const { label, is_active, mcp_enabled, write_enabled, password } = req.body;

      log.debug('[NextcloudApi] Updating share link', { userId, shareLinkId });

      if (!shareLinkId) {
        res.status(400).json({ error: 'Share link ID is required' });
        return;
      }

      const updates: ShareLinkUpdates = {};
      if (typeof label === 'string') {
        updates.label = label.trim() || null;
      }
      if (typeof is_active === 'boolean') {
        updates.is_active = is_active;
      }
      if (typeof mcp_enabled === 'boolean') {
        updates.mcp_enabled = mcp_enabled;
      }
      if (password !== undefined) {
        updates.password = password || null;
      }
      if (typeof write_enabled === 'boolean') {
        if (write_enabled) {
          const refusal = await checkShareWritable(userId, shareLinkId);
          if (refusal) {
            res.status(refusal.status).json(refusal.body);
            return;
          }
        }
        updates.write_enabled = write_enabled;
      }

      if (Object.keys(updates).length === 0) {
        res.status(400).json({ error: 'No valid updates provided' });
        return;
      }

      const updatedLink = await NextcloudShareManager.updateShareLink(userId, shareLinkId, updates);

      res.json(toPublicShareLink(updatedLink));
    } catch (error) {
      const err = error as Error;
      log.error('[NextcloudApi] Error updating share link', { error: err.message });

      if (err.message.includes('not found') || err.message.includes('no permission')) {
        res.status(404).json({
          error: 'Share link not found',
          message: toUserFacingMessage(err),
        });
        return;
      }

      res.status(500).json({
        error: 'Failed to update share link',
        message: toUserFacingMessage(err),
      });
    }
  }
);

export default router;
