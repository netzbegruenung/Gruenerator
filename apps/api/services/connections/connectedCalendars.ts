import {
  calendarProviderSchema,
  type CalendarProvider,
  type CalendarResponse,
} from '@gruenerator/contracts';

import { createLogger } from '../../utils/logger.js';
import { withTimeout } from '../../utils/withTimeout.js';

import { readCalendar } from './calendar.js';
import { ConnectionService } from './ConnectionService.js';

const log = createLogger('connections:calendars');

/** Ein einzelner Kalender endet vor seiner Quelle, sonst risse er die übrigen mit. */
const CALENDAR_TIMEOUT_MS = 12_000;

export interface ConnectedCalendar {
  provider: CalendarProvider;
  /** `null` = verbunden, aber gerade nicht lesbar. Nie als „keine Termine" lesen. */
  data: Pick<CalendarResponse, 'events' | 'free'> | null;
}

/**
 * Alle verbundenen Kalender der Person für einen Zeitraum, wie der Anbieter sie liefert.
 * `strict`: ein Nango-Ausfall wirft, statt wie „nichts verbunden" auszusehen.
 * `eventsOnly`: ohne Verfügbarkeit, `free` bleibt leer (Google lehnt sie über lange Zeiträume ab).
 */
export async function readConnectedCalendars(
  userId: string,
  start: Date,
  end: Date,
  { strict = false, eventsOnly = false }: { strict?: boolean; eventsOnly?: boolean } = {}
): Promise<ConnectedCalendar[]> {
  const connected = new Set(
    (await ConnectionService.listConnections(userId, { strict }))
      .filter((c) => c.connected)
      .map((c) => c.provider)
  );
  const providers = calendarProviderSchema.options.filter((p) => connected.has(p));
  return Promise.all(
    providers.map(async (provider): Promise<ConnectedCalendar> => {
      const load = async () => {
        const { accessToken } = await ConnectionService.getConnection(userId, provider);
        return readCalendar(provider, accessToken, start.toISOString(), end.toISOString(), {
          eventsOnly,
        });
      };
      try {
        return { provider, data: await withTimeout(load(), CALENDAR_TIMEOUT_MS, 'calendar') };
      } catch (error) {
        // Nur die Meldung: die Anfrage im Fehler trägt den Token.
        log.warn(`${provider} skipped: ${(error as Error).message}`);
        return { provider, data: null };
      }
    })
  );
}
