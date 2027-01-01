/**
 * Wo die wählbaren Modelle rechnen und was eine Antwort die Umwelt kostet — als
 * Schulnote (Einstellungen → KI-Modelle).
 *
 * Der Anbieter liefert Fakten (Land, Strommix, PUE, WUE, Kühlung), das Modell
 * die Größe; benotet wird das Modell, weil erst beides zusammen die Wirkung
 * ergibt. PUE und Jahres-Strommix kommen aus `energyFootprint.ts` bzw. den
 * Quellen unten. Recherche-Stand 20.12.2026; die Standorte von Melious
 * (`location`) sind am selben Tag gemessen.
 *
 * Die Formel (festgelegt am 20.12.2026), je 1000 erzeugter Token:
 *   - Strom am Chip = 0,7 Wh × aktive Parameter / 30,7 Mrd. (Anker: Gemma 4 31B,
 *     von GreenPT gemessen und von Berget gemeldet). Die Genauigkeit (FP4, BF16 …)
 *     senkt ihn nicht: dafür gibt es keinen gemessenen Faktor.
 *   - CO₂ = Strom × PUE × Strommix des Landes (ortsbasiert, Jahresmittel);
 *     Note logarithmisch, 0,01 g = 1, 1 g = 6.
 *   - Wasser = Strom × WUE; Note linear, 0 mL = 1, 1 mL = 6.
 *   - Gesamtnote = Mittel aus CO₂ und Wasser je 1000 Token. Fehlt ein Faktor,
 *     gibt es keine Note („?“) — unbekannt ist nie gut, und nichts wird erfunden.
 *   - Die Einzelnoten auf der Karte gelten dem Rechenzentrum, ohne Modellgröße:
 *     CO₂ = Strommix × PUE (50 g/kWh = 1, 400 = 6), Wasser = WUE (0 = 1, 1,5 = 6).
 *   - Spannen (Land bei Hetzner, Rechenzentrum bei Melious) rechnen beide
 *     Enden; benotet wird das Mittel, die Karte zeigt die Enden.
 *   - Transparenz: je veröffentlichtem Wert (Strommix, PUE, WUE, Genauigkeit)
 *     ein Punkt, eine Annahme einen halben; 4 Punkte = 1, 0 = 6. Eigene Note,
 *     zählt nicht zur Gesamtnote.
 *   - Rechenaufwand: Stufe nach aktiven Parametern (unter 5 Mrd. sehr niedrig,
 *     unter 15 niedrig, unter 30 mittel, unter 50 hoch, darüber sehr hoch),
 *     zur Erklärung — in der Note steckt er schon über den Strom.
 * Den PUE, den Melious in jeder Antwort meldet (1,2 bei jedem Upstream), nehmen
 * wir nicht: er ist ein Einheitswert, kein Messwert je Gebäude. Ökostromverträge
 * zählen nicht (ortsbasiert); der Live-Wert von Nowtricity ist nur Anzeige.
 */
import {
  type AiProviderOverview,
  type ComputeLevel,
  type ModelCompute,
  type ModelGrades,
  type ImageModelSite,
  type ModelImpact,
  type ModelOverview,
  type ModelSitesResponse,
  type SiteValueKind,
} from '@gruenerator/contracts';
import { type ImageModelId, TIER_VARIANTS } from '@gruenerator/shared/models';

import { currentGridIntensity, type NowtricityCountry } from '../energy/nowtricity.js';

import { pueFor } from './energyFootprint.js';

const COUNTRY_CODE: Record<NowtricityCountry, string> = {
  germany: 'DE',
  france: 'FR',
  sweden: 'SE',
  finland: 'FI',
};

interface ProviderFacts {
  id: string;
  name: string;
  /** ISO-Ländercode des Firmensitzes. */
  seat: string;
  /** Wo gerechnet wird — bei mehreren ist eines davon gemeint, welches, sagt der Anbieter nicht. */
  regions: readonly NowtricityCountry[];
  /**
   * Strommix des Landes (g CO₂/kWh, Jahresmittel, ortsbasiert): ein Wert, eine
   * Spanne über die möglichen Länder (benotet wird das Mittel) oder `null`.
   */
  grid: { value: number } | { low: number; high: number } | null;
  /** Quelle des Strommix, bei `null` der Grund. */
  gridSource: string;
  /** PUE: ein Wert, eine Spanne über die möglichen Rechenzentren (benotet das Mittel) oder `null`. */
  pue: { value: number } | { low: number; high: number } | null;
  pueSource: string | null;
  cooling: string;
  wue: { low: number; high: number } | null;
  wueKind: SiteValueKind;
  sources: readonly string[];
}

export const AI_PROVIDERS: readonly ProviderFacts[] = [
  {
    id: 'hetzner',
    name: 'Hetzner',
    seat: 'DE',
    // Hetzner nennt für AI Inference kein Rechenzentrum: Falkenstein/Nürnberg
    // oder Helsinki. Spanne Finnland (Ember 2025, 57,5 g) bis Deutschland
    // (UBA 2025, 344 g), benotet das Mittel; weil das Land fehlt, verliert die
    // Transparenz den Strommix-Punkt. Der PUE 1,13 (EMAS) gilt nur für die
    // deutschen Standorte.
    regions: ['germany', 'finland'],
    grid: { low: 58, high: 344 },
    gridSource: 'Ember 2025, Umweltbundesamt 2025',
    pue: { value: pueFor('hetzner') },
    pueSource: 'EMAS-Umwelterklärung, deutsche Standorte',
    cooling: 'Luftkühlung, kein Wasserkreislauf',
    wue: { low: 0, high: 0 },
    wueKind: 'published',
    sources: [
      'https://www.hetzner.com/de/unternehmen/nachhaltigkeit/',
      'https://cdn.hetzner.com/assets/Uploads/downloads/Umwelterklaerung.pdf',
    ],
  },
  {
    id: 'mistral',
    name: 'Mistral',
    seat: 'FR',
    // Mistral sagt nur „EU“ zu und nennt weder Land, PUE noch WUE.
    regions: [],
    grid: null,
    gridSource: 'Mistral nennt nur „EU“',
    pue: null,
    pueSource: null,
    cooling: 'Direkte Flüssigkühlung (Eclairion, Bruyères-le-Châtel)',
    wue: null,
    wueKind: 'unknown',
    sources: [
      'https://baxtel.com/data-center/eclairion-bruyeres-le-chatel',
      'https://datacentersearch.org/sites/eclairion-bruyeres',
    ],
  },
  {
    // `location: FR`, `provider_id: melious` für `:eco` (3 von 3) und `:balanced`
    // (gemessen 20.12.2026) — nicht Berget. In Frankreich vermittelt Melious an OVHcloud
    // (Roubaix, WUE 0,29) oder Scaleway (DC5, 0,214) — welcher, nennt es nicht.
    id: 'melious',
    name: 'Melious',
    seat: 'DE',
    // Frankreich laut RTE 2025; Melious' eigener Faktor lag am 20.12.2026 bei
    // 28 g (carbon_g_co2 / energy_kwh), zählt aber nicht als Landeswert.
    regions: ['france'],
    grid: { value: 19.6 },
    gridSource: 'RTE 2025',
    // Melious meldet 1,2 für jeden Upstream — ein Einheitswert. Stattdessen die
    // Spanne der beiden möglichen Rechenzentren: Scaleway DC5 1,16 (Impact
    // Report 2024) bis OVHcloud Roubaix 1,30 (KPIs FY25).
    pue: { low: 1.16, high: 1.3 },
    pueSource: 'Scaleway DC5 bis OVHcloud Roubaix',
    cooling: 'Geschlossener Wasserkreislauf (OVHcloud oder Scaleway)',
    wue: { low: 0.21, high: 0.29 },
    wueKind: 'published',
    sources: [
      'https://melious.ai/de/models/gemma-4-31b',
      'https://www.ovhcloud.com/sites/default/files/external_files/kpis_fy25.pdf',
      'https://www-uploads.scaleway.com/Impact_Report2024_A4_EN_e63efcae20.pdf',
    ],
  },
  {
    // `location: DE`, `provider_id: infercom` für `:speed` (gemessen 20.12.2026).
    id: 'infercom',
    name: 'Infercom',
    seat: 'LU',
    regions: ['germany'],
    grid: { value: 344 },
    gridSource: 'Umweltbundesamt 2025',
    // PUE nur über Melious gemeldet (Einheitswert 1,2), von Infercom selbst keiner.
    pue: null,
    pueSource: null,
    // „Es kühlt mit Trockenkühlern und freier Kühlung. Die Chips brauchen kein
    // Wasser zur Kühlung.“ (infercom.ai/de/technology, 20.12.2026) — wie bei
    // Hetzner als WUE 0 gewertet. Der Ökostrom dort läuft über
    // Herkunftsnachweise und zählt ortsbasiert nicht.
    cooling: 'Trockenkühler und freie Kühlung, kein Wasser (eigene Racks, München)',
    wue: { low: 0, high: 0 },
    wueKind: 'published',
    sources: ['https://infercom.ai/de/technology/', 'https://infercom.ai/de/trust/'],
  },
  {
    // Upstream von Cortecs (`x-cortecs-provider: nebius`, gemessen 22.12.2026).
    // Welches Rechenzentrum rechnet, nennt weder Cortecs noch Nebius („Nebius
    // places each model where it has capacity for it“). Die veröffentlichten
    // Werte (PUE 1,13 und WUE 0,018) gelten nur für Finnland, also keine Note.
    id: 'nebius',
    name: 'Nebius',
    seat: 'NL',
    regions: [],
    grid: null,
    gridSource: 'Nebius nennt das Land nicht',
    pue: null,
    pueSource: null,
    cooling: 'Außenluft und geschlossene Flüssigkühlung (eigene Rechenzentren)',
    wue: null,
    wueKind: 'unknown',
    sources: [
      'https://nebius.com/sustainability',
      'https://docs.tokenfactory.nebius.com/public-serverless',
    ],
  },
];

/** Welcher Anbieter je `<stufe>:<variante>` rechnet. */
export const MODEL_PROVIDER: Readonly<Record<string, string>> = {
  'gruenerator-small:gemma-eco': 'melious',
  'gruenerator-small:bienenelfe': 'hetzner',
  'gruenerator-medium:gemma-balanced': 'melious',
  'gruenerator-speed:mistral-nano': 'mistral',
  'gruenerator-speed:gemma-speed': 'infercom',
  'gruenerator-ultra:mistral-flash': 'mistral',
  'gruenerator-ultra:inkling-small': 'nebius',
};

interface ComputeFacts {
  activeB: number;
  totalB: number;
  /** Genauigkeit beim Anbieter; `null` = unbekannt, die Transparenz sinkt. */
  precision: string | null;
  /** `published` vom Anbieter, `assumed` aus einer anderen Quelle. */
  kind: SiteValueKind;
  sources: readonly string[];
}

/**
 * Größe und Genauigkeit je `<stufe>:<variante>`, Stand 20.12.2026. Parameter
 * aus den Hugging-Face-Modellkarten. Die Genauigkeit zählt voll nur, wenn der
 * ANBIETER sie für seinen Dienst nennt; aus einer anderen Quelle ist sie eine
 * Annahme (halber Punkt), ohne jede Quelle bleibt sie offen („?“).
 */
export const MODEL_COMPUTE: Readonly<Record<string, ComputeFacts>> = {
  // Dicht, 30,7 Mrd. (Modellkarte). Melious nennt für `:eco` keine Genauigkeit;
  // FP16 ist angenommen (Cortecs listet Berget fp16, Infercom bf16), `:eco`
  // läuft aber auf Melious' eigenen Servern in Frankreich.
  'gruenerator-small:gemma-eco': {
    activeB: 30.7,
    totalB: 30.7,
    precision: 'FP16',
    kind: 'assumed',
    sources: [
      'https://huggingface.co/google/gemma-4-31B-it',
      'https://cortecs.ai/models/gemma-4-31b-it',
    ],
  },
  // `:balanced` läuft wie `:eco` auf Melious' eigenen Servern in Frankreich
  // (gemessen 20.12.2026); dieselbe Annahme FP16.
  'gruenerator-medium:gemma-balanced': {
    activeB: 30.7,
    totalB: 30.7,
    precision: 'FP16',
    kind: 'assumed',
    sources: [
      'https://huggingface.co/google/gemma-4-31B-it',
      'https://cortecs.ai/models/gemma-4-31b-it',
    ],
  },
  // MoE, 384 Experten, 6 aktiv. Hugging Face: FP8; Hetzner serviert NVFP4.
  'gruenerator-small:bienenelfe': {
    activeB: 3.46,
    totalB: 78.1,
    precision: 'NVFP4',
    kind: 'published',
    sources: [
      'https://huggingface.co/Aleph-Alpha/Bienenelfe-1',
      'https://docs.hetzner.com/ai/inference-api/models/models-and-licences/',
    ],
  },
  // Mistral 5 Nano = NemoChonk-Nano-95B-A7B. Die Modellkarte nennt „Precision
  // MXFP4“ für die Gewichte; was die API serviert, nennt Mistral nicht.
  'gruenerator-speed:mistral-nano': {
    activeB: 6.7,
    totalB: 95.2,
    precision: 'MXFP4',
    kind: 'assumed',
    sources: ['https://huggingface.co/mistralai/NemoChonk-Nano-95B-A7B-Preview'],
  },
  // „We serve Gemma 4 31B at its native precision (BF16)“ — Infercom-Blog.
  'gruenerator-speed:gemma-speed': {
    activeB: 30.7,
    totalB: 30.7,
    precision: 'BF16',
    kind: 'published',
    sources: [
      'https://huggingface.co/google/gemma-4-31B-it',
      'https://infercom.ai/blog/gemma-4-local-vs-api/',
    ],
  },
  // Mistral 5 Flash = NemoChonk-Flash-422B-A24B. Die Modellkarte nennt keine
  // Genauigkeit (nur „trained at MXFP8“), die API auch nicht.
  'gruenerator-ultra:mistral-flash': {
    activeB: 24.1,
    totalB: 422.1,
    precision: null,
    kind: 'unknown',
    sources: ['https://huggingface.co/mistralai/NemoChonk-Flash-422B-A24B-Preview'],
  },
  // MoE, „594B total, 17B active“ (384 Experten, 8 aktiv). Die Gewichte sind
  // nativ NVFP4; was Nebius serviert, nennen weder Nebius noch Cortecs.
  'gruenerator-ultra:inkling-small': {
    activeB: 17,
    totalB: 594,
    precision: 'NVFP4',
    kind: 'assumed',
    sources: [
      'https://huggingface.co/thinkingmachines/Inkling-2-Small',
      'https://cortecs.ai/models/inkling-2-small',
    ],
  },
};

/** Linear zwischen dem Wert für die 1 und dem für die 6, eine Nachkommastelle. */
function scale(value: number, best: number, worst: number): number {
  const grade = 1 + ((value - best) / (worst - best)) * 5;
  return Math.round(Math.min(6, Math.max(1, grade)) * 10) / 10;
}

const POINTS: Record<SiteValueKind, number> = { published: 1, assumed: 0.5, unknown: 0 };

/** Mittel der bewertbaren Noten, gleich gewichtet; `null`, wenn keine bewertbar ist. */
function siteKinds(p: AiProviderOverview): SiteValueKind[] {
  return [p.grid.kind, p.pue.kind, p.wueKind];
}

function gridKindOf(grid: ProviderFacts['grid']): SiteValueKind {
  return grid == null || 'low' in grid ? 'unknown' : 'published';
}

/** Stufe nach aktiven Parametern je Wort, in Milliarden. */
export function computeLevel(activeB: number): ComputeLevel {
  if (activeB < 5) return 'very_low';
  if (activeB < 15) return 'low';
  if (activeB < 30) return 'medium';
  if (activeB < 50) return 'high';
  return 'very_high';
}

export function computeOf(f: ComputeFacts): ModelCompute {
  return {
    activeB: f.activeB,
    totalB: f.totalB,
    precision: f.precision,
    level: computeLevel(f.activeB),
    kind: f.kind,
  };
}

/**
 * Strom am Chip je 1000 erzeugter Token für ein dichtes 30,7-Mrd.-Modell
 * (Gemma 4 31B): 0,7 mWh je Token, gemessen von GreenPT (0,72) und von Berget
 * gemeldet (0,66, Melious-Export 16.–20.12.2026). Melious' eigene ~12 mWh sind
 * TDP × Dauer und taugen nicht als Anker.
 */
const WH_PER_1000_TOKENS_AT_31B = 0.7;
const ANCHOR_ACTIVE_B = 30.7;

type Range = { low: number; high: number };

function spanOf(value: number | null, range: Range | null): Range | null {
  if (range) return range;
  return value == null ? null : { low: value, high: value };
}

function round(n: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

/** CO₂ je 1000 Token, logarithmisch: 0,01 g = 1, 1 g = 6. */
function co2Grade(g: number): number {
  return Math.round(Math.min(6, Math.max(1, 1 + (Math.log10(g / 0.01) / 2) * 5)) * 10) / 10;
}

/** Wasser je 1000 Token, linear: 0 mL = 1, 1 mL = 6. */
function waterGrade(ml: number): number {
  return scale(ml, 0, 1);
}

/** Note am Mittel der Spanne, dazu die Noten beider Enden, wenn sie auseinanderliegen. */
function gradeSpan(
  span: Range | null,
  grade: (v: number) => number
): { grade: number | null; range: { best: number; worst: number } | null } {
  if (span == null) return { grade: null, range: null };
  const range = span.low === span.high ? null : { best: grade(span.low), worst: grade(span.high) };
  return { grade: grade((span.low + span.high) / 2), range };
}

export function impactOf(provider: AiProviderOverview, compute: ModelCompute): ModelImpact {
  const wh = (WH_PER_1000_TOKENS_AT_31B * compute.activeB) / ANCHOR_ACTIVE_B;
  const grid = spanOf(provider.grid.yearly, provider.grid.range);
  const pue = spanOf(provider.pue.value, provider.pue.range);
  const wue = provider.wue;
  return {
    wh: round(wh, 3),
    co2:
      grid && pue
        ? {
            low: round((wh / 1000) * pue.low * grid.low, 4),
            high: round((wh / 1000) * pue.high * grid.high, 4),
          }
        : null,
    water: wue ? { low: round(wh * wue.low, 3), high: round(wh * wue.high, 3) } : null,
  };
}

/**
 * Die Einzelnoten gelten dem Rechenzentrum, unabhängig von der Modellgröße:
 * CO₂ je kWh am Chip (Strommix × PUE, 50 g = 1, 400 g = 6) und Wasser (WUE,
 * 0 L/kWh = 1, 1,5 = 6). Die Gesamtnote rechnet je 1000 Token und enthält
 * damit auch die Modellgröße: Mittel aus CO₂ und Wasser je 1000 Token.
 */
export function gradeModel(
  provider: AiProviderOverview,
  compute: ModelCompute,
  impact: ModelImpact
): ModelGrades {
  const points = [...siteKinds(provider), compute.kind].reduce((n, k) => n + POINTS[k], 0);
  const grid = spanOf(provider.grid.yearly, provider.grid.range);
  const pue = spanOf(provider.pue.value, provider.pue.range);
  const co2 = gradeSpan(
    grid && pue ? { low: grid.low * pue.low, high: grid.high * pue.high } : null,
    (v) => scale(v, 50, 400)
  );
  const water = gradeSpan(provider.wue, (v) => scale(v, 0, 1.5));
  const co2PerToken = gradeSpan(impact.co2, co2Grade).grade;
  const waterPerToken = gradeSpan(impact.water, waterGrade).grade;
  return {
    co2: co2.grade,
    co2Range: co2.range,
    water: water.grade,
    waterRange: water.range,
    transparency: scale(4 - points, 0, 4),
    overall:
      co2PerToken == null || waterPerToken == null
        ? null
        : Math.round(((co2PerToken + waterPerToken) / 2) * 10) / 10,
  };
}

async function overview(p: ProviderFacts): Promise<AiProviderOverview> {
  const g = p.grid;
  const pv = p.pue;
  const pueKind: SiteValueKind = pv == null || 'low' in pv ? 'unknown' : 'published';
  const regions = await Promise.all(
    p.regions.map(async (country) => ({
      country: COUNTRY_CODE[country],
      live: await currentGridIntensity(country),
    }))
  );
  return {
    id: p.id,
    name: p.name,
    seat: p.seat,
    regions,
    cooling: p.cooling,
    grid: {
      yearly: g == null ? null : 'low' in g ? Math.round((g.low + g.high) / 2) : g.value,
      yearlySource: p.gridSource,
      kind: gridKindOf(g),
      range: g && 'low' in g ? { low: g.low, high: g.high } : null,
    },
    pue: {
      value:
        pv == null
          ? null
          : 'low' in pv
            ? Math.round(((pv.low + pv.high) / 2) * 100) / 100
            : pv.value,
      kind: pueKind,
      range: pv && 'low' in pv ? { low: pv.low, high: pv.high } : null,
      source: p.pueSource,
    },
    wue: p.wue,
    wueKind: p.wueKind,
    sources: [...p.sources],
  };
}

/**
 * Bildmodelle: nur die Transparenz (Strommix, PUE, WUE je ein Punkt). Black
 * Forest Labs nennt für seine API weder Land noch Rechenzentrum noch Werte.
 * FLUX.2 [klein] rechnet Melious bei Verda (Helsinki, Stand 20.12.2026):
 * Land bekannt (Finnland); PUE 1,2–1,3 je nach Rechenzentrum (FIN-01 bis -03,
 * Design-Werte), welches, nennt niemand — zählt wie jede Spanne als offen;
 * „zero water usage“ nur aus Verdas Pressemitteilung (H200, 11/2024) — Annahme.
 * docs.verda.com/welcome-to-verda/locations-and-sustainability/
 */
const IMAGE_SITES: Readonly<
  Record<ImageModelId, { provider: string; kinds: readonly SiteValueKind[] }>
> = {
  'flux-pro': { provider: 'Black Forest Labs', kinds: ['unknown', 'unknown', 'unknown'] },
  'flux-klein': { provider: 'Black Forest Labs', kinds: ['unknown', 'unknown', 'unknown'] },
  'flux-max': { provider: 'Black Forest Labs', kinds: ['unknown', 'unknown', 'unknown'] },
  'regolo-image': { provider: 'Melious (bei Verda)', kinds: ['published', 'unknown', 'assumed'] },
};

function imageSites(): ImageModelSite[] {
  return Object.entries(IMAGE_SITES).map(([id, site]) => ({
    id: id as ImageModelId,
    provider: site.provider,
    transparency: scale(3 - site.kinds.reduce((n, k) => n + POINTS[k], 0), 0, 3),
  }));
}

export async function buildModelSites(): Promise<ModelSitesResponse> {
  const providers = await Promise.all(AI_PROVIDERS.map(overview));
  const models: ModelOverview[] = Object.entries(TIER_VARIANTS).flatMap(([tier, variants]) =>
    variants.flatMap((v) => {
      const key = `${tier}:${v.id}`;
      const provider = providers.find((p) => p.id === MODEL_PROVIDER[key]);
      const facts = MODEL_COMPUTE[key];
      if (!provider || !facts) return [];
      const compute = computeOf(facts);
      const impact = impactOf(provider, compute);
      return [
        {
          tier,
          variant: v.id,
          provider: provider.id,
          compute,
          impact,
          grades: gradeModel(provider, compute, impact),
          sources: [...facts.sources],
        },
      ];
    })
  );
  return { providers, models, images: imageSites() };
}
