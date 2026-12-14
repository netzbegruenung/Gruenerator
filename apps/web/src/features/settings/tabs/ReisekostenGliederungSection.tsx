/**
 * Einstellungen → Reisekosten → Gliederung (experimental): which Gliederung's
 * form and rates the chat uses, and where that form comes from.
 */
import { type ReisekostenProfil, type ReisekostenVorgabe } from '@gruenerator/contracts';
import { Label, useAnnouncement } from '@gruenerator/ui';
import { useId } from 'react';

import { dateiUrl, useGliederungWaehlen, useVorgaben } from '../../reisekosten/vorgaben';

import ReisekostenVorgabeEditor from './ReisekostenVorgabeEditor';

function SaetzeLesen({ vorgabe }: { vorgabe: ReisekostenVorgabe }) {
  const s = vorgabe.saetze;
  if (!s) return null;
  const eur = (n: number) => `${String(n).replace('.', ',')} €`;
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

function Fehler({ children }: { children: string }) {
  useAnnouncement(children, 'assertive');
  return (
    <p role="alert" className="m-0 py-2 text-sm text-red-700 dark:text-red-300">
      {children}
    </p>
  );
}

export default function ReisekostenGliederungSection({ profil }: { profil: ReisekostenProfil }) {
  const id = useId();
  const { data, isPending, isError } = useVorgaben();
  const waehlen = useGliederungWaehlen();

  const name = data?.gliederungen.find((g) => g.id === data.gliederung)?.name ?? 'Deine Gliederung';

  return (
    <div className="flex flex-col" data-settings-id="reisekosten.gliederung">
      <div className="flex flex-wrap items-baseline gap-x-sm gap-y-xs pb-1">
        <h2 className="m-0 font-[Raleway] text-[15px] font-semibold text-foreground-heading">
          Gliederung
        </h2>
        <span className="self-center rounded-full bg-primary-100 px-2 py-0.5 text-[11px] font-semibold text-primary-700 dark:bg-primary-950 dark:text-primary-200">
          Experimentell
        </span>
      </div>
      <p className="m-0 mb-1.5 mt-0.5 max-w-[64ch] text-[13px] text-grey-600 dark:text-grey-400">
        Der Grünerator füllt im Chat das Formular deiner Gliederung aus und rechnet mit deren
        Sätzen.
      </p>

      <div className="flex flex-col gap-sm py-3.5">
        {isPending && <p className="m-0 text-sm text-grey-500">Lädt …</p>}
        {isError && <Fehler>Die Gliederungen konnten nicht geladen werden.</Fehler>}
        {data && (
          <div className="flex max-w-xs flex-col gap-1">
            <Label htmlFor={id} className="text-xs font-medium text-grey-600 dark:text-grey-300">
              Meine Gliederung
            </Label>
            <select
              id={id}
              className="h-9 rounded-md border border-grey-300 bg-background px-2 text-sm dark:border-grey-700"
              value={data.gliederung ?? ''}
              disabled={waehlen.isPending}
              onChange={(e) => waehlen.mutate({ profil, gliederung: e.target.value || null })}
            >
              <option value="">Nicht gewählt (NRW)</option>
              {data.gliederungen.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {waehlen.isError && <Fehler>{waehlen.error.message}</Fehler>}
      </div>

      {data && (
        <div className="divide-y divide-grey-200 dark:divide-grey-800">
          {data.aktiv === 'eingebaut' && (
            <p className="m-0 py-3.5 text-sm text-foreground">
              Das Formular des Landesverbands NRW ist eingebaut.
            </p>
          )}

          {data.aktiv === 'landesverband' &&
            data.landesverband &&
            !data.darfGliederungBearbeiten && (
              <div className="py-3.5 text-sm text-foreground">
                <p className="m-0">
                  {name} hat sein Formular hinterlegt: {data.landesverband.formular?.name}{' '}
                  {data.landesverband.formular && (
                    <a href={dateiUrl('gliederung')} download className="underline">
                      Herunterladen
                    </a>
                  )}
                </p>
                <SaetzeLesen vorgabe={data.landesverband} />
              </div>
            )}

          {data.gliederung && data.darfGliederungBearbeiten && (
            <ReisekostenVorgabeEditor
              ebene="gliederung"
              vorgabe={data.landesverband}
              titel={`Für alle in ${name} hinterlegen`}
            />
          )}

          {(data.aktiv === 'eigene' || data.aktiv === 'keine') && (
            <>
              <p className="m-0 py-3.5 text-sm text-foreground">
                {name} hat noch kein Formular hinterlegt. Lade dein eigenes hoch – es gilt nur für
                dich, bis der Landesverband eins hinterlegt.
              </p>
              <ReisekostenVorgabeEditor
                ebene="eigene"
                vorgabe={data.eigene}
                titel="Mein eigenes Formular"
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}
