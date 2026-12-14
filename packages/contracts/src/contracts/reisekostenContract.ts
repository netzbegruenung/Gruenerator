/**
 * ts-rest contract for /api/reisekosten — the Reisekosten-Grünerator.
 *
 * The server never sees bank details, address or phone, and never the belege
 * files of text PDFs: the browser computes, fills the official form and merges
 * the attachments. The server stores the rest of a draft, hands out the blank
 * form, and reads belege the browser could not read itself.
 */
import { initContract } from '@ts-rest/core';
import { z } from 'zod';

import {
  abrechnungCreateBodySchema,
  abrechnungListResponseSchema,
  abrechnungSchema,
  abrechnungUpdateBodySchema,
  extractBelegBodySchema,
  extractBelegResponseSchema,
  formularResponseSchema,
  rateKeySchema,
  reisekostenProfilSchema,
  reisekostenErrorResponseSchema,
  reisekostenVorgabenResponseSchema,
  vorgabeFelderBodySchema,
  vorgabeFormularBodySchema,
  vorgabeParamsSchema,
  vorgabeQuerySchema,
  vorgabeSaetzeBodySchema,
} from '../schemas/reisekosten.js';

const c = initContract();

const idOrSlugParams = z.object({ idOrSlug: z.string().min(1) });

export const reisekostenContract = c.router(
  {
    /**
     * POST /api/reisekosten/extract-beleg
     * Classify a beleg and extract amount/date/route — from its text, or (scans
     * and photos) from the file via OCR.
     */
    extractBeleg: {
      method: 'POST',
      path: '/api/reisekosten/extract-beleg',
      body: extractBelegBodySchema,
      responses: {
        200: extractBelegResponseSchema,
        400: reisekostenErrorResponseSchema,
        500: reisekostenErrorResponseSchema,
      },
      summary: 'Classify a beleg and extract amount/date/route',
    },

    /**
     * GET /api/reisekosten/formular?rateKey=… — blank official form + field map.
     * A query parameter, not a path segment: rate keys contain a slash (`de-DE/nrw`).
     */
    formular: {
      method: 'GET',
      path: '/api/reisekosten/formular',
      query: z.object({ rateKey: rateKeySchema }),
      responses: {
        200: formularResponseSchema,
        503: reisekostenErrorResponseSchema,
      },
      summary: 'Blank official Reisekosten form and its field map',
    },

    listAbrechnungen: {
      method: 'GET',
      path: '/api/reisekosten/abrechnungen',
      responses: { 200: abrechnungListResponseSchema },
      summary: "List the user's saved Abrechnungen",
    },

    getAbrechnung: {
      method: 'GET',
      path: '/api/reisekosten/abrechnungen/:idOrSlug',
      pathParams: idOrSlugParams,
      responses: { 200: abrechnungSchema, 404: reisekostenErrorResponseSchema },
      summary: 'Get one Abrechnung by slug or id',
    },

    createAbrechnung: {
      method: 'POST',
      path: '/api/reisekosten/abrechnungen',
      body: abrechnungCreateBodySchema,
      responses: { 201: abrechnungSchema },
      summary: 'Create a draft Abrechnung',
    },

    updateAbrechnung: {
      method: 'PATCH',
      path: '/api/reisekosten/abrechnungen/:idOrSlug',
      pathParams: idOrSlugParams,
      body: abrechnungUpdateBodySchema,
      responses: { 200: abrechnungSchema, 404: reisekostenErrorResponseSchema },
      summary: 'Update state, belege metadata or status of an Abrechnung',
    },

    getProfil: {
      method: 'GET',
      path: '/api/reisekosten/profil',
      responses: { 200: reisekostenProfilSchema },
      summary: 'The fixed details (Funktion, address, phone) every claim starts from',
    },

    putProfil: {
      method: 'PUT',
      path: '/api/reisekosten/profil',
      body: reisekostenProfilSchema,
      responses: { 200: reisekostenProfilSchema, 400: reisekostenErrorResponseSchema },
      summary: 'Save the fixed details for claims',
    },

    /**
     * GET /api/reisekosten/vorgaben — the Gliederungen to choose from, and the
     * form and rates of the chosen one (its admins') and the person's own.
     * Experimental.
     */
    getVorgaben: {
      method: 'GET',
      path: '/api/reisekosten/vorgaben',
      query: vorgabeQuerySchema,
      responses: { 200: reisekostenVorgabenResponseSchema, 400: reisekostenErrorResponseSchema },
      summary: 'Form and rates of the chosen Gliederung',
    },

    /**
     * PUT /api/reisekosten/vorgaben/:ebene/formular — upload a blank form. Its
     * fields are matched to the claim values and its rates read out.
     * `ebene=gliederung` needs LV-Admin (Instanz-Admin for `bund`).
     */
    putVorgabeFormular: {
      method: 'PUT',
      path: '/api/reisekosten/vorgaben/:ebene/formular',
      pathParams: vorgabeParamsSchema,
      query: vorgabeQuerySchema,
      body: vorgabeFormularBodySchema,
      responses: {
        200: reisekostenVorgabenResponseSchema,
        400: reisekostenErrorResponseSchema,
        403: reisekostenErrorResponseSchema,
        413: reisekostenErrorResponseSchema,
      },
      summary: 'Upload the blank form of a Gliederung',
    },

    putVorgabeSaetze: {
      method: 'PUT',
      path: '/api/reisekosten/vorgaben/:ebene/saetze',
      pathParams: vorgabeParamsSchema,
      query: vorgabeQuerySchema,
      body: vorgabeSaetzeBodySchema,
      responses: {
        200: reisekostenVorgabenResponseSchema,
        400: reisekostenErrorResponseSchema,
        403: reisekostenErrorResponseSchema,
      },
      summary: 'Set the rates of a Gliederung',
    },

    /** Correct which claim value goes into which field of the uploaded form. */
    putVorgabeFelder: {
      method: 'PUT',
      path: '/api/reisekosten/vorgaben/:ebene/felder',
      pathParams: vorgabeParamsSchema,
      query: vorgabeQuerySchema,
      body: vorgabeFelderBodySchema,
      responses: {
        200: reisekostenVorgabenResponseSchema,
        400: reisekostenErrorResponseSchema,
        403: reisekostenErrorResponseSchema,
        404: reisekostenErrorResponseSchema,
      },
      summary: 'Correct the field matching of an uploaded form',
    },

    deleteVorgabe: {
      method: 'DELETE',
      path: '/api/reisekosten/vorgaben/:ebene',
      pathParams: vorgabeParamsSchema,
      query: vorgabeQuerySchema,
      body: c.noBody(),
      responses: {
        200: reisekostenVorgabenResponseSchema,
        400: reisekostenErrorResponseSchema,
        403: reisekostenErrorResponseSchema,
      },
      summary: 'Remove the form and rates of a Gliederung',
    },

    deleteAbrechnung: {
      method: 'DELETE',
      path: '/api/reisekosten/abrechnungen/:idOrSlug',
      pathParams: idOrSlugParams,
      body: c.noBody(),
      responses: {
        200: z.object({ success: z.literal(true) }),
        404: reisekostenErrorResponseSchema,
      },
      summary: 'Move an Abrechnung to the Papierkorb',
    },
  },
  { pathPrefix: '' }
);
