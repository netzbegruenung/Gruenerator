/**
 * Wächter über die Routenliste der Barrierefreiheits-Lane (`a11yRoutes.ts`).
 *
 * Liest die echte Routen-Konfiguration statt einer Kopie: eine neue Route in
 * `routes.ts`, die weder gemessen noch begründet ausgenommen ist, macht diesen
 * Test rot — ebenso ein Eintrag, der auf eine Route zeigt, die es nicht mehr
 * gibt. Beide Richtungen, wie bei den anderen Wächtern im Haus.
 *
 * Läuft in der node-Lane von vitest, ohne Browser: `routes.ts` importiert seine
 * Seiten nur per `lazy()`, geladen wird beim Import keine davon.
 */
import { beforeAll, describe, expect, test, vi } from 'vitest';

import { type RouteConfig } from '../../src/config/routes';

import { AUSGENOMMEN, GEMESSEN, musterRegex } from './a11yRoutes';

let routen: RouteConfig[] = [];

beforeAll(async () => {
  // Ohne `window` fiele die Instanz auf `production` zurück, und die Routen im
  // Kanal `internal` fehlten. Die Lane läuft auf localhost, also `local`.
  vi.stubEnv('VITE_INSTANCE_ID', 'local');
  routen = (await import('../../src/config/routes')).routes;
  // Der erste Import zieht den ganzen Routen-Baum durch die Transformation; kalt
  // und auf einer belegten Maschine dauert das länger als die 10 s Vorgabe.
}, 60_000);

const gemessen = new Set(GEMESSEN.map((r) => r.muster));
const ausgenommen = new Set(Object.keys(AUSGENOMMEN));

describe('a11y-Lane: jede Route ist gemessen oder begründet ausgenommen', () => {
  test('keine Route aus routes.ts fehlt', () => {
    const ohneEntscheidung = routen
      .map((r) => r.path)
      .filter((pfad) => !gemessen.has(pfad) && !ausgenommen.has(pfad));
    expect(
      ohneEntscheidung,
      'Neue Route: in apps/web/tests/e2e/a11yRoutes.ts unter GEMESSEN eintragen (mit Fixture in apiFixtures.ts) oder unter AUSGENOMMEN mit Grund.'
    ).toEqual([]);
  });

  test('kein Eintrag zeigt auf eine Route, die es nicht mehr gibt', () => {
    const pfade = new Set(routen.map((r) => r.path));
    expect([...gemessen, ...ausgenommen].filter((m) => !pfade.has(m))).toEqual([]);
  });

  test('keine Route ist zugleich gemessen und ausgenommen, keine doppelt gemessen', () => {
    expect([...gemessen].filter((m) => ausgenommen.has(m))).toEqual([]);
    expect(GEMESSEN.length).toBe(gemessen.size);
  });

  test('jede besuchte Adresse passt zu ihrem Muster', () => {
    const daneben = [
      ...GEMESSEN.map((r) => [r.muster, r.url] as const),
      ...Object.entries(AUSGENOMMEN).flatMap(([m, a]) =>
        a.art === 'weiterleitung' ? [[m, a.url] as const] : []
      ),
    ].filter(([muster, url]) => !musterRegex(muster).test(url));
    expect(daneben).toEqual([]);
  });

  test('ein Muster mit Pflichtparameter belegt seinen Inhalt', () => {
    // Ohne Fixture zeigt eine Parameter-Route „nicht gefunden" oder einen
    // Leerzustand; nur ein sichtbarer Text aus dem Datenstand belegt das Gegenteil.
    const ohneBeleg = GEMESSEN.filter(
      (r) => /(^|\/)(:[^/?]+(\/|$)|\*)/.test(r.muster) && !r.inhalt
    ).map((r) => r.muster);
    expect(ohneBeleg).toEqual([]);
  });

  test('„intern" heißt Kanal internal, und jede andere Ausnahme hat einen Grund', () => {
    const kanal = new Map(routen.map((r) => [r.path, r.channel]));
    const falsch = Object.entries(AUSGENOMMEN).filter(([muster, a]) =>
      a.art === 'intern' ? kanal.get(muster) !== 'internal' : 'warum' in a && !a.warum.trim()
    );
    expect(falsch).toEqual([]);
  });
});
