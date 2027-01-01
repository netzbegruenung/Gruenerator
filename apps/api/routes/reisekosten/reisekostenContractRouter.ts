/**
 * ts-rest router for /api/reisekosten — the Reisekosten-Grünerator.
 *   - extractBeleg:   classify + extract a beleg (from its text, or OCR for scans)
 *   - formular:       blank official form + field map; the browser fills it
 *   - *Abrechnung(en): saved drafts, owner-scoped, trashed into the Papierkorb
 *   - *Profil:        the fixed details (Funktion, address, phone) every claim starts from
 *
 * The browser computes and renders the PDF. A saved Abrechnung never carries
 * address, phone or bank details — the contract's `reisekostenServerStateSchema`
 * strips them and the service parses once more before writing. Address and
 * phone live once in the Profil instead; bank details never arrive here.
 *
 * requireAuth is applied at the path prefix in routes.ts, so `req.user` is
 * always present; getUserId() throws only as a safety guard.
 */
import { reisekostenContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import {
  createAbrechnung,
  getAbrechnung,
  listAbrechnungen,
  toAbrechnung,
  trashAbrechnung,
  updateAbrechnung,
} from '../../services/reisekosten/abrechnungService.js';
import { FormularNichtLesbarError } from '../../services/reisekosten/formularAnalyse.js';
import { getFormular } from '../../services/reisekosten/formularService.js';
import {
  getReisekostenProfil,
  saveReisekostenProfil,
} from '../../services/reisekosten/profilService.js';
import {
  formularDatei,
  getVorgabenUebersicht,
  isGliederung,
  loescheVorgabe,
  speichereFelder,
  speichereFormular,
  speichereSaetze,
  VorgabeFehler,
} from '../../services/reisekosten/vorgabenService.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { toUserFacingMessage } from '../../utils/errors/index.js';
import { createLogger } from '../../utils/logger.js';

import { extractBeleg } from './extractService.js';

import type { UserProfile } from '../../services/user/types.js';
import type { Application, Request, Response } from 'express';

const log = createLogger('reisekostenContract');
const s = initServer();

function getUserId(req: Request): string {
  const user = req.user as UserProfile | undefined;
  if (!user?.id) throw new Error('Authentication required');
  return user.id;
}

function akteurOf(req: Request) {
  const user = req.user as UserProfile | undefined;
  return { userId: getUserId(req), email: user?.email ?? null };
}

/** Known Vorgabe failures become their status; anything else is rethrown. */
function vorgabeFehler(error: unknown) {
  if (error instanceof VorgabeFehler) {
    return { status: error.status, body: { error: toUserFacingMessage(error) } };
  }
  if (error instanceof FormularNichtLesbarError) {
    return { status: 400 as const, body: { error: toUserFacingMessage(error) } };
  }
  throw error;
}

const NOT_FOUND = { status: 404 as const, body: { error: 'Abrechnung nicht gefunden.' } };

export const reisekostenContractRouter = s.router(reisekostenContract, {
  extractBeleg: async (args) => {
    try {
      return { status: 200 as const, body: await extractBeleg(args.body) };
    } catch (error) {
      log.error('[reisekosten] extractBeleg failed:', (error as Error).message);
      return { status: 500 as const, body: { error: 'Beleg konnte nicht ausgewertet werden.' } };
    }
  },

  formular: async (args) => {
    const formular = await getFormular(args.query.rateKey);
    if (!formular) {
      return {
        status: 503 as const,
        body: { error: 'Das Formular ist auf diesem Server nicht hinterlegt.' },
      };
    }
    return { status: 200 as const, body: formular };
  },

  listAbrechnungen: async (args) => {
    const rows = await listAbrechnungen(getUserId(args.req));
    return { status: 200 as const, body: { abrechnungen: rows.map(toAbrechnung) } };
  },

  getAbrechnung: async (args) => {
    const row = await getAbrechnung(getUserId(args.req), args.params.idOrSlug);
    return row ? { status: 200 as const, body: toAbrechnung(row) } : NOT_FOUND;
  },

  createAbrechnung: async (args) => {
    const row = await createAbrechnung(getUserId(args.req), args.body.state);
    return { status: 201 as const, body: toAbrechnung(row) };
  },

  updateAbrechnung: async (args) => {
    const row = await updateAbrechnung(getUserId(args.req), args.params.idOrSlug, args.body);
    return row ? { status: 200 as const, body: toAbrechnung(row) } : NOT_FOUND;
  },

  getProfil: async (args) => ({
    status: 200 as const,
    body: await getReisekostenProfil(getUserId(args.req)),
  }),

  putProfil: async (args) => {
    const { gliederung } = args.body;
    if (gliederung && !(await isGliederung(gliederung))) {
      return { status: 400 as const, body: { error: 'Unbekannte Gliederung.' } };
    }
    return {
      status: 200 as const,
      body: await saveReisekostenProfil(getUserId(args.req), args.body),
    };
  },

  getVorgaben: async (args) => {
    try {
      return {
        status: 200 as const,
        body: await getVorgabenUebersicht(akteurOf(args.req), args.query.gliederung),
      };
    } catch (error) {
      return vorgabeFehler(error) as { status: 400; body: { error: string } };
    }
  },

  putVorgabeFormular: async (args) => {
    try {
      const body = await speichereFormular(
        akteurOf(args.req),
        args.params.ebene,
        args.body,
        args.query.gliederung
      );
      return { status: 200 as const, body };
    } catch (error) {
      return vorgabeFehler(error) as { status: 400 | 403 | 413; body: { error: string } };
    }
  },

  putVorgabeSaetze: async (args) => {
    try {
      const body = await speichereSaetze(
        akteurOf(args.req),
        args.params.ebene,
        args.body.saetze,
        args.query.gliederung
      );
      return { status: 200 as const, body };
    } catch (error) {
      return vorgabeFehler(error) as { status: 400 | 403; body: { error: string } };
    }
  },

  putVorgabeFelder: async (args) => {
    try {
      const body = await speichereFelder(
        akteurOf(args.req),
        args.params.ebene,
        args.body.felder,
        args.query.gliederung
      );
      return { status: 200 as const, body };
    } catch (error) {
      return vorgabeFehler(error) as { status: 400 | 403 | 404; body: { error: string } };
    }
  },

  deleteVorgabe: async (args) => {
    try {
      const body = await loescheVorgabe(
        akteurOf(args.req),
        args.params.ebene,
        args.query.gliederung
      );
      return { status: 200 as const, body };
    } catch (error) {
      return vorgabeFehler(error) as { status: 400 | 403; body: { error: string } };
    }
  },

  deleteAbrechnung: async (args) => {
    const done = await trashAbrechnung(getUserId(args.req), args.params.idOrSlug);
    return done ? { status: 200 as const, body: { success: true as const } } : NOT_FOUND;
  },
});

const MIME = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const;

/**
 * GET /api/reisekosten/vorgaben/:ebene/datei — the uploaded blank form. A plain
 * route: ts-rest has no binary response. Anyone in the Gliederung may read its
 * form; the own one only its owner (the query is scoped to the session user).
 */
async function formularDownload(req: Request, res: Response): Promise<void> {
  const ebene = req.params.ebene;
  if (ebene !== 'gliederung' && ebene !== 'eigene') {
    res.status(404).json({ error: 'Nicht gefunden' });
    return;
  }
  const override = typeof req.query.gliederung === 'string' ? req.query.gliederung : undefined;
  try {
    const datei = await formularDatei(akteurOf(req), ebene, override);
    if (!datei) {
      res.status(404).json({ error: 'Kein Formular hochgeladen.' });
      return;
    }
    res.setHeader('Content-Type', MIME[datei.art]);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(datei.name)}`
    );
    res.send(datei.bytes);
  } catch (error) {
    if (error instanceof VorgabeFehler) {
      res.status(error.status).json({ error: toUserFacingMessage(error) });
      return;
    }
    throw error;
  }
}

export function mountReisekostenContractRouter(app: Application): void {
  app.get('/api/reisekosten/vorgaben/:ebene/datei', (req, res, next) => {
    formularDownload(req, res).catch(next);
  });
  createExpressEndpoints(reisekostenContract, reisekostenContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'reisekostenContract'),
  });
}
