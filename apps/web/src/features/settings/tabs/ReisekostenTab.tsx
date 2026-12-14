/**
 * Einstellungen → Reisekosten: the details every Reisekostenabrechnung needs
 * and that do not change from trip to trip. Funktion, Wahl/Beschluss, address
 * and phone are saved on the server, so the chat fills them in (the address is
 * also where each trip starts). Bank details stay in this browser — the chat
 * leaves them blank for handwriting, the web form fills them in.
 */
import { type ReisekostenProfil } from '@gruenerator/contracts';
import { Button, Input, Label, useAnnouncement } from '@gruenerator/ui';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { PiLockSimple } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { reisekostenKeys } from '../../reisekosten/api';
import { istMusterIban, usePrivatStore } from '../../reisekosten/privatStore';
import {
  LEERES_PROFIL,
  reisekostenProfilQuery,
  saveReisekostenProfil,
  useReisekostenProfil,
} from '../../reisekosten/profil';
import SettingsRow from '../components/SettingsRow';
import SettingsSection from '../components/SettingsSection';
import { SettingsFormSkeleton } from '../components/SettingsSkeleton';
import { getSettingsEntry } from '../settingsCatalog';
import { useSettingsDialogStore } from '../settingsDialogStore';

import ReisekostenGliederungSection from './ReisekostenGliederungSection';

export const prefetch = (queryClient: QueryClient) => {
  void queryClient.prefetchQuery(reisekostenProfilQuery);
};

type Feld = keyof ReisekostenProfil;

function Field({
  id,
  label,
  value,
  onChange,
  ...rest
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoComplete?: string;
  inputMode?: 'numeric' | 'tel';
  className?: string;
}) {
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${rest.className ?? ''}`}>
      <Label htmlFor={id} className="text-xs font-medium text-grey-600 dark:text-grey-300">
        {label}
      </Label>
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={rest.placeholder}
        autoComplete={rest.autoComplete}
        inputMode={rest.inputMode}
      />
    </div>
  );
}

function AngabenForm({ gespeichert }: { gespeichert: ReisekostenProfil }) {
  const id = useId();
  const qc = useQueryClient();
  // Only the edits are local: a profile that arrives later (the one-time move
  // of a browser-stored address) still shows in every untouched field.
  const [entwurf, setEntwurf] = useState<Partial<ReisekostenProfil>>({});
  const werte = { ...gespeichert, ...entwurf };
  const [status, setStatus] = useState<'ruhe' | 'speichert' | 'gespeichert' | 'fehler'>('ruhe');

  const set = (feld: Feld) => (v: string) => {
    setEntwurf((e) => ({ ...e, [feld]: v }));
    setStatus('ruhe');
  };
  const geaendert = (Object.keys(werte) as Feld[]).some((k) => werte[k] !== gespeichert[k]);

  const speichern = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('speichert');
    try {
      const saved = await saveReisekostenProfil(werte);
      qc.setQueryData(reisekostenKeys.profil, saved);
      setEntwurf({});
      setStatus('gespeichert');
    } catch {
      setStatus('fehler');
    }
  };

  const entry = getSettingsEntry('reisekosten.angaben');
  return (
    <form
      onSubmit={(e) => void speichern(e)}
      data-settings-id="reisekosten.angaben"
      aria-label={entry.title}
      className="flex scroll-mt-4 flex-col gap-sm py-3.5"
    >
      <div className="grid grid-cols-1 gap-sm sm:grid-cols-2">
        <Field
          id={`${id}-funktion`}
          label="Funktion"
          value={werte.funktion}
          onChange={set('funktion')}
          placeholder="z. B. Delegierte*r zum Länderrat"
        />
        <Field
          id={`${id}-wahl`}
          label="Wahl/Beschluss vom"
          value={werte.wahlBeschlussVom}
          onChange={set('wahlBeschlussVom')}
          placeholder="TT.MM.JJJJ"
        />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-sm">
        <Field
          id={`${id}-strasse`}
          label="Straße"
          value={werte.strasse}
          onChange={set('strasse')}
          autoComplete="address-line1"
        />
        <Field id={`${id}-hausnr`} label="Nr." value={werte.hausnr} onChange={set('hausnr')} />
      </div>
      <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-sm">
        <Field
          id={`${id}-plz`}
          label="PLZ"
          value={werte.plz}
          onChange={set('plz')}
          inputMode="numeric"
          autoComplete="postal-code"
        />
        <Field
          id={`${id}-ort`}
          label="Ort"
          value={werte.ort}
          onChange={set('ort')}
          autoComplete="address-level2"
        />
      </div>
      <Field
        id={`${id}-tel`}
        label="Telefon für Rückfragen"
        value={werte.telefon}
        onChange={set('telefon')}
        inputMode="tel"
        autoComplete="tel"
        className="sm:max-w-[50%]"
      />
      <div className="flex flex-wrap items-center gap-sm">
        <Button type="submit" size="sm" disabled={!geaendert || status === 'speichert'}>
          {status === 'speichert' ? 'Speichert …' : 'Speichern'}
        </Button>
        <StatusText
          text={
            status === 'gespeichert'
              ? 'Gespeichert.'
              : status === 'fehler'
                ? 'Nicht gespeichert – bitte noch einmal versuchen.'
                : ''
          }
        />
      </div>
    </form>
  );
}

function Bankverbindung() {
  const id = useId();
  const bank = usePrivatStore((s) => s.daten);
  const setBank = usePrivatStore((s) => s.setDaten);
  return (
    <div
      data-settings-id="reisekosten.bankverbindung"
      className="flex scroll-mt-4 flex-col gap-sm py-3.5"
    >
      <p className="m-0 flex items-center gap-2 text-xs text-grey-500 dark:text-grey-400">
        <PiLockSimple aria-hidden className="size-4 shrink-0" />
        Bleibt nur in diesem Browser und wird nie an den Grünerator gesendet. Im Chat bleibt die
        IBAN deshalb leer: trag sie auf dem Ausdruck von Hand ein.
      </p>
      <div className="grid grid-cols-1 gap-sm sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Field
          id={`${id}-iban`}
          label={istMusterIban(bank.iban) ? 'IBAN (Musterdaten – bitte ersetzen)' : 'IBAN'}
          value={bank.iban}
          onChange={(iban) => setBank({ iban })}
        />
        <Field id={`${id}-bic`} label="BIC" value={bank.bic} onChange={(bic) => setBank({ bic })} />
      </div>
    </div>
  );
}

export default function ReisekostenTab() {
  const { data, isPending, isError } = useReisekostenProfil();

  if (isPending) return <SettingsFormSkeleton />;

  return (
    <div className="flex flex-col gap-lg">
      {!isError && <ReisekostenGliederungSection profil={data ?? LEERES_PROFIL} />}

      <SettingsSection
        title="Reisekosten"
        description="Diese Angaben trägt der Grünerator in jede Reisekostenabrechnung ein, im Chat wie unter Reisekosten. Deine Anschrift ist dabei auch der Start deiner Reisen."
      >
        {isError ? (
          <p className="m-0 py-md text-sm text-grey-500">
            Deine Angaben konnten nicht geladen werden.
          </p>
        ) : (
          <AngabenForm gespeichert={data ?? LEERES_PROFIL} />
        )}
      </SettingsSection>

      <SettingsSection title="Bankverbindung">
        <Bankverbindung />
      </SettingsSection>

      <SettingsSection title="Abrechnungen">
        <SettingsRow id="reisekosten.abrechnungen">
          <Button
            asChild
            variant="outline"
            onClick={() => useSettingsDialogStore.getState().close()}
          >
            <Link to="/reisekosten">Öffnen</Link>
          </Button>
        </SettingsRow>
      </SettingsSection>
    </div>
  );
}

/** Short status next to a button; read once through the announcer, not a live region of its own. */
function StatusText({ text }: { text: string }) {
  useAnnouncement(text);
  return <span className="text-xs text-grey-500">{text}</span>;
}
