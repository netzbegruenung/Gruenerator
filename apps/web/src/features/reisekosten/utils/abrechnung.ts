import { computeReisekosten, emptyReisekostenState } from '@gruenerator/shared/reisekosten';

import type { Abrechnung } from '@gruenerator/contracts';

/** What gets paid out; totals need no private data, so the empty address/IBAN do not change it. */
export function auszahlung(a: Abrechnung): number {
  const leer = emptyReisekostenState().stammdaten;
  return computeReisekosten({ ...a.state, stammdaten: { ...leer, ...a.state.stammdaten } })
    .auszahlung;
}

/** Start date of the trip, or "ohne Datum". */
export function zeitraum(a: Abrechnung): string {
  const d = a.state.reise.reisebeginn.slice(0, 10);
  return d ? new Date(`${d}T12:00:00`).toLocaleDateString('de-DE') : 'ohne Datum';
}
