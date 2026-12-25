/**
 * Rate configuration for the Reisekosten engine — data-driven per
 * Landesverband / audience. NRW is shipped first; AT and other LVs are added
 * here as new entries (see CLAUDE.md: AT is a first-class audience).
 */
import {
  type RateKey,
  type ReisekostenSaetze,
  type ReisekostenState,
} from '@gruenerator/contracts';

export interface RateConfig {
  key: RateKey;
  label: string;
  /** €/km for a car (Pkw). */
  kmSatzPkw: number;
  /** €/km for a motorcycle/scooter. */
  kmSatzMotorrad: number;
  /** Km reimbursable without a Vorstandsbeschluss (outbound + return). */
  kmObergrenze: number;
  /** One-day trip meal allowance. */
  verpflegungEintaegig: number;
  /** Arrival/departure day (time-independent) meal allowance. */
  verpflegungAnreiseAbreise: number;
  /** Full in-between day (24h absence) meal allowance. */
  verpflegungZwischentag: number;
  /** A one-day trip needs strictly more than this many hours of absence. */
  eintaegigMinStunden: number;
  /** Deduction for a provided breakfast. */
  abzugFruehstueck: number;
  /** Deduction for a provided lunch or dinner (each). */
  abzugHauptmahlzeit: number;
  /** Per-night flat rate for a private overnight without receipt. */
  uebernachtungPauschale: number;
  /** Submission deadline in months after the expense date. */
  fristMonate: number;
}

export const RATES: Record<RateKey, RateConfig> = {
  'de-DE/nrw': {
    key: 'de-DE/nrw',
    label: 'NRW (gültig ab 1.7.2025)',
    kmSatzPkw: 0.3,
    kmSatzMotorrad: 0.2,
    kmObergrenze: 500,
    verpflegungEintaegig: 14,
    verpflegungAnreiseAbreise: 14,
    verpflegungZwischentag: 28,
    eintaegigMinStunden: 8,
    abzugFruehstueck: 5.6,
    abzugHauptmahlzeit: 11.2,
    uebernachtungPauschale: 20,
    fristMonate: 3,
  },
};

export const DEFAULT_RATE_KEY: RateKey = 'de-DE/nrw';

export function getRate(key: RateKey): RateConfig {
  return RATES[key] ?? RATES[DEFAULT_RATE_KEY];
}

/**
 * Rates for a Gliederung that has not stated its own: the tax-free flat rates
 * of § 9 Abs. 4a EStG (14 / 28 €, breakfast 20 %, lunch/dinner 40 % of 28 €),
 * 0,30 €/km (§ 9 Abs. 1 Nr. 4a EStG for business trips), the BRKG overnight
 * flat rate and its six-month deadline. No km cap.
 */
export const STANDARD_SAETZE: ReisekostenSaetze = {
  kmSatzPkw: 0.3,
  kmSatzMotorrad: 0.2,
  kmObergrenze: null,
  verpflegungEintaegig: 14,
  verpflegungAnreiseAbreise: 14,
  verpflegungZwischentag: 28,
  eintaegigMinStunden: 8,
  abzugFruehstueck: 5.6,
  abzugHauptmahlzeit: 11.2,
  uebernachtungPauschale: 20,
  fristMonate: 6,
};

/** The Gliederung's own rates in the engine's shape. */
export function rateFromSaetze(key: RateKey, saetze: ReisekostenSaetze): RateConfig {
  return {
    key,
    label: 'Sätze der Gliederung',
    ...saetze,
    kmObergrenze: saetze.kmObergrenze ?? Number.POSITIVE_INFINITY,
  };
}

/** The rates a claim is computed with: its own snapshot, else the built-in ones. */
export function rateFor(state: Pick<ReisekostenState, 'rateKey' | 'saetze'>): RateConfig {
  return state.saetze ? rateFromSaetze(state.rateKey, state.saetze) : getRate(state.rateKey);
}
