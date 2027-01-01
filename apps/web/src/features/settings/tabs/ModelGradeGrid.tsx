/**
 * Noten der KI-Modelle in Einstellungen → KI-Modelle: ein Karten-Raster, je
 * wählbarem Modell eine Karte mit Notenchips für Rechenaufwand, CO₂, Strom,
 * Wasser und Transparenz (ein Satz im Tooltip), beste Note zuerst. Anbieter, Standort,
 * Kühlung und Messwerte stehen im Popover hinter dem Info-Knopf.
 * Noten und Werte rechnet der Server (`apps/api/services/usage/modelSites.ts`).
 */
import {
  type AiProviderOverview,
  type ComputeLevel,
  type ModelOverview,
  type SiteValueKind,
  type Span,
} from '@gruenerator/contracts';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@gruenerator/ui';
import { type ReactNode } from 'react';
import { type IconType } from 'react-icons';
import { PiCpu, PiDrop, PiInfo, PiLeaf, PiSealCheck } from 'react-icons/pi';

const de = (n: number, digits = 2) => n.toLocaleString('de-DE', { maximumFractionDigits: digits });

/**
 * Schulnote mit Tendenz: der Server rechnet auf eine Nachkommastelle, gezeigt
 * wird die ganze Note mit „+“ oder „−“, wenn der Wert mindestens 0,2 von ihr
 * abliegt. 1,0 ist der beste Ankerwert oder besser und heißt deshalb 1+.
 */
function schoolGrade(g: number): { short: string; spoken: string } {
  if (g <= 1) return { short: '1+', spoken: '1 plus' };
  const n = wholeGrade(g);
  const d = g - n;
  if (n < 6 && d >= 0.2) return { short: `${n}−`, spoken: `${n} minus` };
  if (d <= -0.2) return { short: `${n}+`, spoken: `${n} plus` };
  return { short: `${n}`, spoken: `${n}` };
}

/** Ganze Note; x,5 zählt zur besseren (5,5 ist 5−, nicht 6+). */
function wholeGrade(g: number): number {
  return Math.min(6, Math.max(1, Math.ceil(g - 0.5)));
}

/** Heller Grund, dunkle Schrift je Notenstufe — lesbar in beiden Modi. */
function toneOf(grade: number | null): string {
  if (grade == null) return 'bg-grey-100 text-grey-500 dark:bg-grey-800 dark:text-grey-400';
  const step = wholeGrade(grade);
  if (step <= 1) return 'bg-green-100 text-green-900 dark:bg-green-900/50 dark:text-green-100';
  if (step === 2) return 'bg-lime-100 text-lime-900 dark:bg-lime-900/50 dark:text-lime-100';
  if (step === 3) return 'bg-yellow-100 text-yellow-900 dark:bg-yellow-900/50 dark:text-yellow-100';
  if (step === 4) return 'bg-orange-100 text-orange-900 dark:bg-orange-900/50 dark:text-orange-100';
  return 'bg-red-100 text-red-900 dark:bg-red-900/50 dark:text-red-100';
}

const ESTIMATED: Record<SiteValueKind, string> = {
  published: '',
  assumed: ' (geschätzt)',
  unknown: '',
};

const COUNTRY_NAME: Record<string, string> = {
  DE: 'Deutschland',
  FR: 'Frankreich',
  SE: 'Schweden',
  LU: 'Luxemburg',
  FI: 'Finnland',
};

type GradeKey = 'compute' | 'co2' | 'water' | 'transparency';

const CARD_KEYS = ['co2', 'water', 'transparency'] as const;

/** Ein Modell mit seinem Anbieter: der Anbieter liefert die Fakten, das Modell die Noten. */
export interface GradedModel {
  key: string;
  name: string;
  model: ModelOverview;
  provider: AiProviderOverview;
}

function span(r: Span, digits: number): string {
  return r.low === r.high ? de(r.low, digits) : `${de(r.low, digits)}–${de(r.high, digits)}`;
}

const LEVEL_LABEL: Record<ComputeLevel, string> = {
  very_low: 'sehr niedrig',
  low: 'niedrig',
  medium: 'mittel',
  high: 'hoch',
  very_high: 'sehr hoch',
};

const GRADE_META: Record<GradeKey, { label: string; icon: IconType }> = {
  compute: { label: 'Rechenaufwand', icon: PiCpu },
  co2: { label: 'CO₂', icon: PiLeaf },
  water: { label: 'Wasser', icon: PiDrop },
  transparency: { label: 'Transparenz', icon: PiSealCheck },
};

/** Was eine Note meint, für den Tooltip auf der Karte. */
function explain(key: GradeKey, m: GradedModel): string {
  const p = m.provider;
  switch (key) {
    case 'compute':
      return 'Wie viel das Modell je Wort rechnet, nach seinen aktiven Parametern. Mehr Rechnen kann bessere Antworten heißen; den Strom dafür zählt die CO₂-Note schon mit.';
    case 'co2':
      if (m.model.impact.co2)
        return 'CO₂ je 1000 Wörter: Strom am Chip × Rechenzentrum (PUE) × Strommix des Landes.';
      return p.grid.yearly == null
        ? 'Der Anbieter nennt nicht, in welchem Land er rechnet. Darum keine Note.'
        : 'Der Anbieter veröffentlicht nicht, wie viel Strom sein Rechenzentrum zusätzlich braucht (PUE). Darum keine Note.';
    case 'water':
      return m.model.impact.water
        ? 'Wasser, das das Rechenzentrum je kWh verdunstet (WUE).'
        : 'Der Anbieter veröffentlicht keinen Wasserwert. Darum keine Note.';
    case 'transparency':
      return 'Ob Strommix, PUE, WUE und die Genauigkeit des Modells veröffentlicht sind. Eine Schätzung zählt halb. Zählt nicht zur Gesamtnote.';
  }
}

/** Die Rechnung im Popover: Faktoren und Ergebnis, ohne Noten. */
function measures(m: GradedModel): [GradeKey | 'pue' | 'grid', string, string][] {
  const p = m.provider;
  const c = m.model.compute;
  const i = m.model.impact;
  return [
    [
      'compute',
      'Strom am Chip',
      `${de(i.wh)} Wh je 1000 Wörter · ${de(c.activeB, 1)} Mrd. aktive Parameter${
        c.activeB === c.totalB ? '' : ` von ${de(c.totalB, 1)}`
      } · ${c.precision == null ? 'Genauigkeit ?' : `${c.precision}${ESTIMATED[c.kind]}`}`,
    ],
    [
      'pue',
      'PUE',
      p.pue.value == null
        ? '?'
        : `${p.pue.range ? span(p.pue.range, 2) : de(p.pue.value)}${p.pue.source ? ` · ${p.pue.source}` : ''}`,
    ],
    [
      'grid',
      'Strommix',
      p.grid.yearly == null
        ? `? · ${p.grid.yearlySource}`
        : `${p.grid.range ? span(p.grid.range, 0) : de(p.grid.yearly, 0)} g CO₂/kWh · ${p.grid.yearlySource}`,
    ],
    ['co2', 'CO₂', i.co2 ? `${span(i.co2, 3)} g je 1000 Wörter` : '?'],
    [
      'water',
      'Wasser',
      i.water && p.wue
        ? `${span(i.water, 2)} mL je 1000 Wörter · WUE ${span(p.wue, 2)} L/kWh${ESTIMATED[p.wueKind]}`
        : '?',
    ],
  ];
}

function GradeLabel({
  grade,
  range,
  className = '',
}: {
  grade: number | null;
  range?: { best: number; worst: number } | null;
  className?: string;
}) {
  if (grade == null)
    return (
      <span className={className} aria-label="unbekannt">
        ?
      </span>
    );
  // Eine Spanne in ganzen Noten („1–2“); fallen beide Enden auf dieselbe, gilt die Mitte.
  if (range && wholeGrade(range.best) !== wholeGrade(range.worst)) {
    const best = wholeGrade(range.best);
    const worst = wholeGrade(range.worst);
    return (
      <span className={className} aria-label={`Note ${best} bis ${worst}`}>
        {best}–{worst}
      </span>
    );
  }
  const g = schoolGrade(grade);
  return (
    <span className={className} aria-label={`Note ${g.spoken}`}>
      {g.short}
    </span>
  );
}

function GradePill({ m, k }: { m: GradedModel; k: (typeof CARD_KEYS)[number] }) {
  const g = m.model.grades;
  const grade = g[k];
  const { label, icon: Icon } = GRADE_META[k];
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium ${toneOf(grade)}`}
        >
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          {label}
          <GradeLabel
            grade={grade}
            range={k === 'co2' ? g.co2Range : k === 'water' ? g.waterRange : null}
            className="font-semibold tabular-nums"
          />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        <p className="m-0 text-sm">{explain(k, m)}</p>
      </TooltipContent>
    </Tooltip>
  );
}

/** Transparenz eines Bildmodells: mehr wissen wir für Bilder nicht. */
export function ImageTransparencyPill({ provider, grade }: { provider: string; grade: number }) {
  const { label, icon: Icon } = GRADE_META.transparency;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium ${toneOf(grade)}`}
        >
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          {label}
          <GradeLabel grade={grade} className="font-semibold tabular-nums" />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        <p className="m-0 text-sm">
          {grade >= 6
            ? `${provider} nennt weder Land noch Rechenzentrum noch Strom- oder Wasserwerte. Darum gibt es für Bilder keine weitere Note.`
            : `${provider} veröffentlicht nur einen Teil von Strommix, PUE und Wasserwert. Eine Schätzung zählt halb.`}
        </p>
      </TooltipContent>
    </Tooltip>
  );
}

/** Rechenaufwand als Stufe, neutral gefärbt — er ist keine Note. */
function ComputePill({ m }: { m: GradedModel }) {
  const { label, icon: Icon } = GRADE_META.compute;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-grey-100 px-3 text-xs font-medium text-grey-900 dark:bg-grey-800 dark:text-grey-100"
        >
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          {label}
          <span className="font-semibold">{LEVEL_LABEL[m.model.compute.level]}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        <p className="m-0 text-sm">{explain('compute', m)}</p>
      </TooltipContent>
    </Tooltip>
  );
}

function ModelDetails({ m }: { m: GradedModel }) {
  const provider = m.provider;
  const sources = [...m.model.sources, ...provider.sources];
  const live = provider.regions
    .flatMap((r) =>
      r.live ? [`${COUNTRY_NAME[r.country] ?? r.country} ${de(r.live.value, 0)} g CO₂/kWh`] : []
    )
    .join(', ');
  const facts: [string, ReactNode][] = [
    ...(live ? [['Netz jetzt', live] as [string, ReactNode]] : []),
    ['Kühlung', provider.cooling],
  ];
  return (
    <div className="flex flex-col gap-4">
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        {facts.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-grey-500 dark:text-grey-400">{k}</dt>
            <dd className="m-0 text-foreground">{v}</dd>
          </div>
        ))}
      </dl>
      <ul className="m-0 flex list-none flex-col gap-2 border-t border-grey-200 p-0 pt-4 dark:border-grey-800">
        {measures(m).map(([k, label, value]) => (
          <li key={k} className="grid grid-cols-[6.5rem_1fr] items-baseline gap-x-2 text-sm">
            <span className="text-grey-500 dark:text-grey-400">{label}</span>
            <span className="text-foreground">{value}</span>
          </li>
        ))}
      </ul>
      {sources.length > 0 && (
        <p className="m-0 border-t border-grey-200 pt-3 text-xs text-grey-500 dark:border-grey-800 dark:text-grey-400">
          Quellen:{' '}
          {sources.map((url, i) => (
            <span key={url}>
              {i > 0 && ' · '}
              <a href={url} target="_blank" rel="noreferrer" className="underline">
                {new URL(url).hostname.replace(/^www\./, '')}
              </a>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

/** „Gehostet von Hetzner aus Deutschland in Deutschland oder Finnland“. */
function hostedBy(p: AiProviderOverview): string {
  const name = (code: string) => COUNTRY_NAME[code] ?? code;
  const where = p.regions.length
    ? ` in ${p.regions.map((r) => name(r.country)).join(' oder ')}`
    : ', Serverstandort nicht genannt';
  return `Gehostet von ${p.name} aus ${name(p.seat)}${where}`;
}

function ModelCard({ m }: { m: GradedModel }) {
  const { name } = m;
  const raw = m.model.grades.overall;
  const overall = raw == null ? { short: '?', spoken: 'unbekannt' } : schoolGrade(raw);
  return (
    <article className="flex flex-col gap-4 rounded-2xl bg-grey-50 p-5 dark:bg-grey-900">
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-1">
          <h3 className="m-0 truncate text-base font-semibold text-foreground">{name}</h3>
          <Popover>
            <PopoverTrigger
              aria-label={`Details zu ${name}`}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-grey-500 hover:bg-grey-200 hover:text-foreground dark:hover:bg-grey-800"
            >
              <PiInfo className="h-4 w-4" aria-hidden="true" />
            </PopoverTrigger>
            <PopoverContent align="start" className="w-96">
              <ModelDetails m={m} />
            </PopoverContent>
          </Popover>
        </div>
        <span
          className={`inline-flex h-10 min-w-10 items-center justify-center rounded-xl px-2 text-base leading-none font-bold tabular-nums ${toneOf(raw)}`}
          aria-label={`Gesamtnote ${overall.spoken}`}
        >
          {overall.short}
        </span>
      </header>
      <p className="m-0 -mt-2 text-sm text-grey-600 dark:text-grey-400">{hostedBy(m.provider)}</p>
      <div className="flex flex-wrap gap-2 border-t border-grey-200 pt-4 dark:border-grey-800">
        {CARD_KEYS.map((k) => (
          <GradePill key={k} m={m} k={k} />
        ))}
        <ComputePill m={m} />
      </div>
    </article>
  );
}

/** Alle wählbaren Modelle als Raster, beste Gesamtnote zuerst. */
export function ModelGradeGrid({ models }: { models: GradedModel[] }) {
  const sorted = [...models].sort(
    (a, b) =>
      (a.model.grades.overall ?? 7) - (b.model.grades.overall ?? 7) || a.name.localeCompare(b.name)
  );
  const providers = models.map((m) => m.provider);
  const live = providers.some((p) => p.regions.some((r) => r.live));
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {sorted.map((m) => (
          <ModelCard key={m.key} m={m} />
        ))}
      </div>
      <p className="m-0 text-xs text-grey-500 dark:text-grey-400">
        Schulnoten von 1+ bis 6, geschätzt je 1000 Wörter: Strom am Chip nach Modellgröße, mal
        Rechenzentrum und Strommix für CO₂, mal Wasserverbrauch für Wasser. Die Gesamtnote ist das
        Mittel aus beiden; fehlt ein Wert, steht „?“.
        {live && (
          <>
            {' '}
            Aktuelle Netzdaten von{' '}
            <a
              href="https://www.nowtricity.com"
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              Nowtricity
            </a>
            .
          </>
        )}
      </p>
    </div>
  );
}
