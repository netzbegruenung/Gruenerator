/**
 * The text each field of a Reisekosten form shows, per claim value
 * (`FORM_FIELD_KEYS`). One source for every filler: the browser drawing the NRW
 * form at measured coordinates, and the server filling an uploaded form of
 * another Gliederung by its matched fields.
 */
import {
  type ComputeResult,
  type FormFieldKey,
  type ReisekostenState,
} from '@gruenerator/contracts';

import { rateFor } from './rateConfig.js';

export function formatEuro(n: number): string {
  return `${n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

export function formatKm(n: number): string {
  return n.toLocaleString('de-DE', { maximumFractionDigits: 1 });
}

/** `2026-03-14T07:30` → `14.03.2026` / `07:30`; empty when unparsable. */
export function splitDateTime(iso: string): { datum: string; zeit: string } {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(iso);
  if (!m) return { datum: '', zeit: '' };
  const [, y, mo, d, h, mi] = m;
  return { datum: `${d}.${mo}.${y}`, zeit: h && mi ? `${h}:${mi}` : '' };
}

export function formatDatum(d: Date): string {
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** Standard fonts only encode WinAnsi; anything else becomes "?" instead of throwing. */
/** Text per field key; a missing key stays blank on the form. */
export type FieldValues = Partial<Record<FormFieldKey, string>>;

export function fieldValues(state: ReisekostenState, c: ComputeResult, heute: Date): FieldValues {
  const { stammdaten: s, reise, fahrt, uebernachtung } = state;
  const rate = rateFor(state);
  const beginn = splitDateTime(reise.reisebeginn);
  const rueckkehr = splitDateTime(reise.rueckkehr);
  const v: FieldValues = {
    name: s.name,
    funktion: s.funktion ?? '',
    wahlBeschlussVom: s.wahlBeschlussVom ?? '',
    strasse: s.strasse,
    hausnr: s.hausnr,
    email: s.email,
    plzOrt: [s.plz, s.ort].filter(Boolean).join(' '),
    telefon: s.telefon ?? '',
    iban: s.iban,
    bic: s.bic ?? '',
    anlass: reise.anlass,
    ziel: reise.ziel,
    beginnDatum: beginn.datum,
    beginnZeit: beginn.zeit,
    rueckkehrDatum: rueckkehr.datum,
    rueckkehrZeit: rueckkehr.zeit,
    summeFahrtkosten: formatEuro(c.fahrtkosten.summe),
    summeVerpflegung: formatEuro(c.verpflegung.summe),
    summeUebernachtung: formatEuro(c.uebernachtung.summe),
    gesamtbetrag: formatEuro(c.gesamt),
    spende: c.spende > 0 ? formatEuro(c.spende) : '',
    auszahlung: formatEuro(c.auszahlung),
    datum: formatDatum(heute),
  };

  if (c.fahrtkosten.bahn > 0) v.bahn = formatEuro(c.fahrtkosten.bahn);
  if (c.fahrtkosten.oepnv > 0) v.oepnv = formatEuro(c.fahrtkosten.oepnv);
  if (c.fahrtkosten.miete > 0) v.miete = formatEuro(c.fahrtkosten.miete);
  if (c.fahrtkosten.taxi > 0) v.taxi = formatEuro(c.fahrtkosten.taxi);
  if (c.fahrtkosten.sonstiges > 0) v.sonstiges = formatEuro(c.fahrtkosten.sonstiges);

  // 1.3 splits what `computeKfz` sums: Pkw up to the cap, the Mehr-km with a
  // Vorstandsbeschluss on their own row, other vehicles on the third row.
  const kfz = fahrt.kfz;
  if (kfz && kfz.km > 0) {
    if (kfz.fahrzeug === 'motorrad') {
      const km = kfz.vorstandsbeschluss ? kfz.km : Math.min(kfz.km, rate.kmObergrenze);
      v.kradKm = formatKm(km);
      v.kradBetrag = formatEuro(km * rate.kmSatzMotorrad);
    } else {
      const basis = Math.min(kfz.km, rate.kmObergrenze);
      v.kfzKm = formatKm(basis);
      v.kfzBetrag = formatEuro(basis * rate.kmSatzPkw);
      const mehr = kfz.km - basis;
      if (kfz.vorstandsbeschluss && mehr > 0) {
        v.kfzMehrKm = formatKm(mehr);
        v.kfzMehrBetrag = formatEuro(mehr * rate.kmSatzPkw);
      }
    }
  }

  if (uebernachtung?.modus === 'beleg') {
    v.uebernachtungBeleg = formatEuro(c.uebernachtung.summe);
  } else if (uebernachtung?.modus === 'pauschal') {
    v.naechte = String(uebernachtung.naechte ?? 0);
    v.uebernachtungPauschal = formatEuro(c.uebernachtung.summe);
  }
  return v;
}
