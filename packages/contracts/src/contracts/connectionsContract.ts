/**
 * ts-rest-Vertrag der Ordneransicht verbundener Konten.
 *
 * Hängt unter `/api/connections`, wo `requireAuth` am Präfix sitzt (routes.ts).
 * Ein abgelaufener Konto-Zugang antwortet mit 403, nicht 401: 401 heisst im
 * Chat-Client „unsere Sitzung ist weg“ und löst die Sitzungsprüfung aus.
 *
 * Die alte Route `/:providerKey/files` bleibt daneben stehen: sie liefert die
 * Rohformen der Anbieter, und ausgelieferte Mobile-Apps lesen sie weiter.
 */
import { initContract } from '@ts-rest/core';

import {
  calendarParamsSchema,
  calendarQuerySchema,
  calendarResponseSchema,
  cloudExportParamsSchema,
  connectorProviderParamsSchema,
  connectorSendBodySchema,
  connectorSendResponseSchema,
  connectorTargetParamsSchema,
  connectorTargetsQuerySchema,
  connectorTargetsResponseSchema,
  driveBrowseErrorSchema,
  driveBrowseParamsSchema,
  driveBrowseQuerySchema,
  driveBrowseResponseSchema,
  driveConnectLinkResponseSchema,
  driveUploadBodySchema,
  driveUploadResponseSchema,
  googlePickerConfigResponseSchema,
} from '../schemas/connections.js';

const c = initContract();

export const connectionsContract = c.router(
  {
    calendar: {
      method: 'GET',
      path: '/api/connections/:provider/calendar',
      pathParams: calendarParamsSchema,
      query: calendarQuerySchema,
      responses: {
        200: calendarResponseSchema,
        403: driveBrowseErrorSchema,
        500: driveBrowseErrorSchema,
      },
      summary: 'Termine und freie Zeiten im eigenen Hauptkalender lesen',
    },
    browse: {
      method: 'GET',
      path: '/api/connections/:provider/browse',
      pathParams: driveBrowseParamsSchema,
      query: driveBrowseQuerySchema,
      responses: {
        200: driveBrowseResponseSchema,
        403: driveBrowseErrorSchema,
        404: driveBrowseErrorSchema,
        500: driveBrowseErrorSchema,
      },
      summary: 'Einen Ordner des verbundenen Laufwerks auflisten',
    },
    connectLink: {
      method: 'POST',
      path: '/api/connections/:provider/connect-link',
      pathParams: connectorProviderParamsSchema,
      body: c.noBody(),
      responses: {
        200: driveConnectLinkResponseSchema,
        403: driveBrowseErrorSchema,
        // Anbieter auf dieser Instanz noch nicht eingerichtet.
        409: driveBrowseErrorSchema,
        500: driveBrowseErrorSchema,
      },
      summary: 'Nango-Link zum Verbinden genau dieses Laufwerks',
    },
    upload: {
      method: 'POST',
      path: '/api/connections/:provider/upload',
      pathParams: cloudExportParamsSchema,
      contentType: 'multipart/form-data',
      body: driveUploadBodySchema,
      responses: {
        200: driveUploadResponseSchema,
        400: driveBrowseErrorSchema,
        403: driveBrowseErrorSchema,
        413: driveBrowseErrorSchema,
        500: driveBrowseErrorSchema,
      },
      summary: 'Eine Word-Datei in das verbundene Laufwerk exportieren',
    },
    targets: {
      method: 'GET',
      path: '/api/connections/:provider/targets',
      pathParams: connectorTargetParamsSchema,
      query: connectorTargetsQuerySchema,
      responses: {
        200: connectorTargetsResponseSchema,
        403: driveBrowseErrorSchema,
        404: driveBrowseErrorSchema,
        500: driveBrowseErrorSchema,
      },
      summary: 'Eine Ebene der Zielwahl (Teams- oder Slack-Kanäle)',
    },
    send: {
      method: 'POST',
      path: '/api/connections/:provider/send',
      pathParams: connectorTargetParamsSchema,
      contentType: 'multipart/form-data',
      body: connectorSendBodySchema,
      responses: {
        200: connectorSendResponseSchema,
        400: driveBrowseErrorSchema,
        403: driveBrowseErrorSchema,
        404: driveBrowseErrorSchema,
        413: driveBrowseErrorSchema,
        500: driveBrowseErrorSchema,
      },
      summary: 'Einen Export an das gewählte Ziel schicken',
    },
    googlePicker: {
      method: 'GET',
      path: '/api/connections/google/picker',
      responses: {
        200: googlePickerConfigResponseSchema,
        403: driveBrowseErrorSchema,
        404: driveBrowseErrorSchema,
        500: driveBrowseErrorSchema,
      },
      summary: 'Token, API-Key und App-ID für den Google Picker',
    },
  },
  { pathPrefix: '' }
);
