/**
 * Form and rates of a Gliederung (or of the person alone), experimental: upload
 * the blank form, check the rates read out of it and the matching of its fields
 * to the claim values. Used in Einstellungen → Reisekosten and, for LV admins,
 * in Einstellungen → Landesverband.
 */
import {
  type FormFieldKey,
  type ReisekostenSaetze,
  type ReisekostenVorgabe,
  type VorgabeEbene,
} from '@gruenerator/contracts';
import { STANDARD_SAETZE } from '@gruenerator/shared/reisekosten';
import { Button, Input, Label, useAnnouncement, useConfirm } from '@gruenerator/ui';
import { useId, useRef, useState } from 'react';

import { dateiUrl, useVorgabeAktion } from '../../reisekosten/vorgaben';

export const FELD_LABEL: Record<FormFieldKey, string> = {
  name: 'Name',
  funktion: 'Funktion',
  wahlBeschlussVom: 'Wahl/Beschluss vom',
  strasse: 'Straße',
  hausnr: 'Hausnummer',
  email: 'E-Mail',
  plzOrt: 'PLZ und Ort',
  telefon: 'Telefon',
  iban: 'IBAN',
  bic: 'BIC',
  anlass: 'Anlass der Reise',
  ziel: 'Reiseziel',
  beginnDatum: 'Beginn: Datum',
  beginnZeit: 'Beginn: Uhrzeit',
  rueckkehrDatum: 'Rückkehr: Datum',
  rueckkehrZeit: 'Rückkehr: Uhrzeit',
  bahn: 'Bahn',
  oepnv: 'ÖPNV',
  kfzKm: 'Pkw: Kilometer',
  kfzBetrag: 'Pkw: Betrag',
  kfzMehrKm: 'Pkw: Mehr-Kilometer',
  kfzMehrBetrag: 'Pkw: Mehr-Betrag',
  kradKm: 'Motorrad: Kilometer',
  kradBetrag: 'Motorrad: Betrag',
  miete: 'Mietwagen',
  taxi: 'Taxi',
  sonstiges: 'Sonstige Fahrtkosten',
  summeFahrtkosten: 'Summe Fahrtkosten',
  summeVerpflegung: 'Summe Verpflegung',
  uebernachtungBeleg: 'Übernachtung mit Beleg',
  naechte: 'Anzahl Nächte',
  uebernachtungPauschal: 'Übernachtung pauschal',
  summeUebernachtung: 'Summe Übernachtung',
  gesamtbetrag: 'Gesamtbetrag',
  spende: 'Spende',
  auszahlung: 'Auszahlungsbetrag',
  datum: 'Datum der Abrechnung',
};

const FELD_KEYS = Object.keys(FELD_LABEL) as FormFieldKey[];

type SatzFeld = {
  key: keyof ReisekostenSaetze;
  label: string;
  einheit: string;
  /** Empty means "none" (null). */
  leerErlaubt?: boolean;
};

const SATZ_FELDER: SatzFeld[] = [
  { key: 'kmSatzPkw', label: 'km-Satz Pkw', einheit: '€/km' },
  { key: 'kmSatzMotorrad', label: 'km-Satz Motorrad', einheit: '€/km' },
  { key: 'kmObergrenze', label: 'km-Obergrenze (leer = keine)', einheit: 'km', leerErlaubt: true },
  { key: 'verpflegungEintaegig', label: 'Verpflegung eintägig', einheit: '€' },
  { key: 'verpflegungAnreiseAbreise', label: 'Verpflegung An-/Abreisetag', einheit: '€' },
  { key: 'verpflegungZwischentag', label: 'Verpflegung voller Tag', einheit: '€' },
  { key: 'eintaegigMinStunden', label: 'Mindestabwesenheit eintägig', einheit: 'h' },
  { key: 'abzugFruehstueck', label: 'Abzug Frühstück', einheit: '€' },
  { key: 'abzugHauptmahlzeit', label: 'Abzug Mittag-/Abendessen', einheit: '€' },
  { key: 'uebernachtungPauschale', label: 'Übernachtungspauschale', einheit: '€/Nacht' },
  { key: 'fristMonate', label: 'Frist für die Abrechnung', einheit: 'Monate' },
];

const zuText = (v: number | null) => (v === null ? '' : String(v).replace('.', ','));

function parseSaetze(text: Record<string, string>): ReisekostenSaetze | string {
  const out: Record<string, number | null> = {};
  for (const f of SATZ_FELDER) {
    const raw = (text[f.key] ?? '').trim().replace(',', '.');
    if (raw === '' && f.leerErlaubt) {
      out[f.key] = null;
      continue;
    }
    const n = Number(raw);
    if (raw === '' || !Number.isFinite(n) || n < 0) return `${f.label}: bitte eine Zahl eintragen.`;
    out[f.key] = n;
  }
  return out as unknown as ReisekostenSaetze;
}

const eur = (n: number) => `${String(n).replace('.', ',')} €`;

/** The rates as a read-only list. */
export function SaetzeLesen({ vorgabe }: { vorgabe: ReisekostenVorgabe }) {
  const s = vorgabe.saetze;
  if (!s) return null;
  const zeilen: [string, string][] = [
    ['Pkw', `${eur(s.kmSatzPkw)}/km`],
    ['Motorrad', `${eur(s.kmSatzMotorrad)}/km`],
    ['km-Obergrenze', s.kmObergrenze === null ? 'keine' : `${s.kmObergrenze} km`],
    ['Verpflegung eintägig', eur(s.verpflegungEintaegig)],
    ['An-/Abreisetag', eur(s.verpflegungAnreiseAbreise)],
    ['Voller Tag', eur(s.verpflegungZwischentag)],
    ['Übernachtungspauschale', `${eur(s.uebernachtungPauschale)}/Nacht`],
    ['Frist', `${s.fristMonate} Monate`],
  ];
  return (
    <dl className="m-0 mt-2 grid grid-cols-[auto_1fr] gap-x-md gap-y-1 text-xs text-grey-600 dark:text-grey-300">
      {zeilen.map(([k, v]) => (
        <div key={k} className="contents">
          <dt>{k}</dt>
          <dd className="m-0">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

const formatDatum = (iso: string) =>
  new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });

/** Short status next to a button; read once through the announcer, not a live region of its own. */
function StatusText({ text }: { text: string }) {
  useAnnouncement(text);
  return <span className="text-xs text-grey-500">{text}</span>;
}

function Fehler({ children }: { children: string }) {
  useAnnouncement(children, 'assertive');
  return <p className="m-0 text-sm text-red-700 dark:text-red-300">{children}</p>;
}

function SaetzeForm({
  vorgabe,
  ebene,
  gliederung,
}: {
  vorgabe: ReisekostenVorgabe | null;
  ebene: VorgabeEbene;
  gliederung?: string;
}) {
  const id = useId();
  const aktion = useVorgabeAktion(ebene, gliederung);
  const start = vorgabe?.saetze ?? STANDARD_SAETZE;
  const [text, setText] = useState<Record<string, string>>(() =>
    Object.fromEntries(SATZ_FELDER.map((f) => [f.key, zuText(start[f.key])]))
  );
  const [fehler, setFehler] = useState<string | null>(null);
  const [gespeichert, setGespeichert] = useState(false);
  // Rates read out of an upload still need a look, so those open for editing.
  const [bearbeiten, setBearbeiten] = useState(Boolean(vorgabe?.saetzeAusFormular));
  const fehlen = new Set(vorgabe?.saetzeFehlen ?? []);

  if (!bearbeiten) {
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-sm">
          <h3 className="m-0 text-sm font-medium text-foreground">Sätze</h3>
          <Button type="button" size="sm" variant="ghost" onClick={() => setBearbeiten(true)}>
            Bearbeiten
          </Button>
        </div>
        {vorgabe?.saetze ? (
          <SaetzeLesen vorgabe={vorgabe} />
        ) : (
          <p className="m-0 text-xs text-grey-600 dark:text-grey-400">
            Steuerfreie Pauschalen ({eur(STANDARD_SAETZE.kmSatzPkw)}/km Pkw)
          </p>
        )}
        <StatusText text={gespeichert ? 'Gespeichert.' : ''} />
      </div>
    );
  }

  const speichern = (e: React.FormEvent) => {
    e.preventDefault();
    setGespeichert(false);
    const saetze = parseSaetze(text);
    if (typeof saetze === 'string') {
      setFehler(saetze);
      return;
    }
    setFehler(null);
    aktion.mutate(
      { art: 'saetze', saetze },
      {
        onSuccess: () => {
          setGespeichert(true);
          setBearbeiten(false);
        },
        onError: (err) => setFehler(err.message),
      }
    );
  };

  return (
    <form
      onSubmit={speichern}
      aria-label="Sätze"
      className="flex flex-col gap-sm"
      onChange={() => setGespeichert(false)}
    >
      <h3 className="m-0 text-sm font-medium text-foreground">Sätze</h3>
      {!vorgabe?.saetze && (
        <p className="m-0 text-xs text-grey-600 dark:text-grey-400">
          Noch keine Sätze hinterlegt – gerechnet wird mit den steuerfreien Pauschalen.
        </p>
      )}
      {vorgabe?.saetze && vorgabe.saetzeAusFormular && (
        <p className="m-0 text-xs text-grey-600 dark:text-grey-400">
          Aus dem Formular gelesen – bitte prüfen.
        </p>
      )}
      <div className="grid grid-cols-1 gap-sm sm:grid-cols-2">
        {SATZ_FELDER.map((f) => {
          const fehltImFormular = fehlen.has(f.key);
          return (
            <div key={f.key} className="flex min-w-0 flex-col gap-1">
              <Label
                htmlFor={`${id}-${f.key}`}
                className="text-xs font-medium text-grey-600 dark:text-grey-300"
              >
                {f.label} ({f.einheit})
              </Label>
              <Input
                id={`${id}-${f.key}`}
                inputMode="decimal"
                value={text[f.key] ?? ''}
                aria-describedby={fehltImFormular ? `${id}-${f.key}-hinweis` : undefined}
                onChange={(e) => setText((t) => ({ ...t, [f.key]: e.target.value }))}
              />
              {fehltImFormular && (
                <span
                  id={`${id}-${f.key}-hinweis`}
                  className="text-xs text-amber-700 dark:text-amber-300"
                >
                  nicht im Formular gefunden
                </span>
              )}
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-sm">
        <Button type="submit" size="sm" disabled={aktion.isPending}>
          {aktion.isPending ? 'Speichert …' : 'Sätze speichern'}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setBearbeiten(false)}>
          Abbrechen
        </Button>
      </div>
      {fehler && <Fehler>{fehler}</Fehler>}
    </form>
  );
}

function FelderZuordnung({
  vorgabe,
  ebene,
  gliederung,
}: {
  vorgabe: ReisekostenVorgabe;
  ebene: VorgabeEbene;
  gliederung?: string;
}) {
  const id = useId();
  const aktion = useVorgabeAktion(ebene, gliederung);
  const felder = vorgabe.formular?.felder ?? [];
  const [auswahl, setAuswahl] = useState<Record<string, FormFieldKey | null>>(() =>
    Object.fromEntries(felder.map((f) => [f.ref, f.key]))
  );
  const [fehler, setFehler] = useState<string | null>(null);
  const [gespeichert, setGespeichert] = useState(false);
  if (felder.length === 0) return null;

  const zugeordnet = felder.filter((f) => f.key !== null).length;
  const speichern = () => {
    setFehler(null);
    setGespeichert(false);
    aktion.mutate(
      { art: 'felder', felder: felder.map((f) => ({ ref: f.ref, key: auswahl[f.ref] ?? null })) },
      { onSuccess: () => setGespeichert(true), onError: (err) => setFehler(err.message) }
    );
  };

  return (
    <details className="rounded-md border border-grey-200 px-sm py-2 dark:border-grey-800">
      <summary className="cursor-pointer text-sm font-medium text-foreground">
        Feldzuordnung prüfen ({zugeordnet} von {felder.length} zugeordnet)
      </summary>
      <div className="mt-sm flex flex-col gap-sm">
        {felder.map((f, i) => (
          <div key={f.ref} className="flex flex-wrap items-center gap-x-sm gap-y-1">
            <Label htmlFor={`${id}-${i}`} className="min-w-0 flex-1 basis-44 text-xs">
              {f.label || f.ref}
            </Label>
            <select
              id={`${id}-${i}`}
              className="h-8 max-w-full rounded-md border border-grey-300 bg-background px-2 text-xs dark:border-grey-700"
              value={auswahl[f.ref] ?? ''}
              onChange={(e) => {
                setGespeichert(false);
                setAuswahl((a) => ({
                  ...a,
                  [f.ref]: (e.target.value || null) as FormFieldKey | null,
                }));
              }}
            >
              <option value="">– nicht ausfüllen –</option>
              {FELD_KEYS.map((k) => (
                <option key={k} value={k}>
                  {FELD_LABEL[k]}
                </option>
              ))}
            </select>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-sm">
          <Button type="button" size="sm" onClick={speichern} disabled={aktion.isPending}>
            {aktion.isPending ? 'Speichert …' : 'Zuordnung speichern'}
          </Button>
          <StatusText text={gespeichert ? 'Gespeichert.' : ''} />
        </div>
        {fehler && <Fehler>{fehler}</Fehler>}
      </div>
    </details>
  );
}

export interface ReisekostenVorgabeEditorProps {
  ebene: VorgabeEbene;
  /** Overrides the person's chosen Gliederung (LV tab). */
  gliederungOverride?: string;
  vorgabe: ReisekostenVorgabe | null;
  /** Heading of the block, e.g. "Für alle in NRW hinterlegen". */
  titel: string;
}

export default function ReisekostenVorgabeEditor({
  ebene,
  gliederungOverride,
  vorgabe,
  titel,
}: ReisekostenVorgabeEditorProps) {
  const confirm = useConfirm();
  const inputRef = useRef<HTMLInputElement>(null);
  const aktion = useVorgabeAktion(ebene, gliederungOverride);
  const [fehler, setFehler] = useState<string | null>(null);
  const formular = vorgabe?.formular ?? null;

  const hochladen = (file: File | undefined) => {
    if (!file) return;
    setFehler(null);
    aktion.mutate({ art: 'hochladen', file }, { onError: (err) => setFehler(err.message) });
    if (inputRef.current) inputRef.current.value = '';
  };

  const entfernen = () => {
    void confirm({
      title: 'Formular und Sätze entfernen?',
      description: 'Das hochgeladene Formular und die Sätze werden gelöscht.',
    }).then((ok) => {
      if (!ok) return;
      setFehler(null);
      aktion.mutate({ art: 'entfernen' }, { onError: (err) => setFehler(err.message) });
    });
  };

  const hochladenLaeuft = aktion.isPending && aktion.variables?.art === 'hochladen';
  useAnnouncement(hochladenLaeuft ? 'Formular wird ausgewertet …' : '');

  return (
    <section aria-label={titel} className="flex flex-col gap-sm py-3.5">
      <h3 className="m-0 text-sm font-medium text-foreground">{titel}</h3>
      <p className="m-0 max-w-[64ch] text-xs text-grey-600 dark:text-grey-400">
        Der Grünerator füllt das Formular im Chat automatisch aus. Das ist experimentell: prüfe die
        ausgefüllte Datei vor dem Einreichen.
      </p>

      <div className="flex flex-wrap items-center gap-sm">
        {formular && (
          <span className="text-sm text-foreground">
            {formular.name}
            <span className="text-xs text-grey-500">
              {' '}
              · hochgeladen am {formatDatum(formular.hochgeladenAm)}
            </span>
          </span>
        )}
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.xlsx"
          className="sr-only"
          aria-label={`${titel}: Formular auswählen (PDF oder Excel)`}
          onChange={(e) => hochladen(e.target.files?.[0])}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={aktion.isPending}
          onClick={() => inputRef.current?.click()}
        >
          {formular ? 'Formular ersetzen' : 'Formular hochladen (PDF oder Excel)'}
        </Button>
        {formular && (
          <>
            <Button asChild size="sm" variant="ghost">
              <a href={dateiUrl(ebene, gliederungOverride)} download>
                Herunterladen
              </a>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={aktion.isPending}
              onClick={entfernen}
            >
              Entfernen
            </Button>
          </>
        )}
      </div>
      {hochladenLaeuft && (
        <p className="m-0 text-sm text-grey-600 dark:text-grey-300">Formular wird ausgewertet …</p>
      )}
      {fehler && <Fehler>{fehler}</Fehler>}

      <SaetzeForm
        key={`${ebene}-${vorgabe?.aktualisiertAm ?? 'neu'}`}
        vorgabe={vorgabe}
        ebene={ebene}
        gliederung={gliederungOverride}
      />
      {vorgabe && (
        <FelderZuordnung
          key={`felder-${vorgabe.aktualisiertAm}`}
          vorgabe={vorgabe}
          ebene={ebene}
          gliederung={gliederungOverride}
        />
      )}
    </section>
  );
}
