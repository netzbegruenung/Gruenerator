/**
 * Einstellungen → Reisekosten: the details every Reisekostenabrechnung needs
 * and that do not change from trip to trip. The tab only shows what is set;
 * each row opens a dialog to change it. Funktion, Wahl/Beschluss, address and
 * phone are saved on the server, so the chat fills them in (the address is
 * also where each trip starts). Bank details stay in this browser — the chat
 * leaves them blank for handwriting, the web form fills them in.
 */
import { type ReisekostenProfil } from '@gruenerator/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  toast,
} from '@gruenerator/ui';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { PiBank, PiIdentificationCard, PiLockSimple, PiReceipt } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { reisekostenKeys } from '../../reisekosten/api';
import { istMusterIban, usePrivatStore } from '../../reisekosten/privatStore';
import {
  LEERES_PROFIL,
  reisekostenProfilQuery,
  saveReisekostenProfil,
  useReisekostenProfil,
} from '../../reisekosten/profil';
import { SettingsList, SettingsListRow } from '../components/SettingsListRow';
import SettingsSection from '../components/SettingsSection';
import { SettingsFormSkeleton } from '../components/SettingsSkeleton';
import { getSettingsEntry } from '../settingsCatalog';
import { useSettingsDialogStore } from '../settingsDialogStore';

import ReisekostenGliederungRow from './ReisekostenGliederungSection';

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

/** One line per filled-in part; empty when nothing is set. */
function angabenZeilen(p: ReisekostenProfil): string[] {
  const funktion = [p.funktion, p.wahlBeschlussVom && `gewählt am ${p.wahlBeschlussVom}`]
    .filter(Boolean)
    .join(', ');
  const strasse = [p.strasse, p.hausnr].filter(Boolean).join(' ');
  const ort = [p.plz, p.ort].filter(Boolean).join(' ');
  const anschrift = [strasse, ort].filter(Boolean).join(', ');
  return [funktion, anschrift, p.telefon && `Tel. ${p.telefon}`].filter(Boolean);
}

function AngabenDialog({
  gespeichert,
  open,
  onOpenChange,
}: {
  gespeichert: ReisekostenProfil;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const id = useId();
  const qc = useQueryClient();
  const [werte, setWerte] = useState<ReisekostenProfil>(gespeichert);
  const [speichert, setSpeichert] = useState(false);
  const set = (feld: Feld) => (v: string) => setWerte((w) => ({ ...w, [feld]: v }));
  const geaendert = (Object.keys(werte) as Feld[]).some((k) => werte[k] !== gespeichert[k]);

  const speichern = async (e: React.FormEvent) => {
    e.preventDefault();
    setSpeichert(true);
    try {
      const saved = await saveReisekostenProfil(werte);
      qc.setQueryData(reisekostenKeys.profil, saved);
      toast.success('Angaben gespeichert.');
      onOpenChange(false);
    } catch {
      toast.error('Nicht gespeichert – bitte noch einmal versuchen.');
    } finally {
      setSpeichert(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={(e) => void speichern(e)} className="flex flex-col gap-sm">
          <DialogHeader>
            <DialogTitle>Angaben für Abrechnungen</DialogTitle>
            <DialogDescription>
              Steht in jeder Abrechnung, im Chat wie unter Reisekosten. Deine Anschrift ist auch der
              Start deiner Reisen.
            </DialogDescription>
          </DialogHeader>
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
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Abbrechen
            </Button>
            <Button type="submit" disabled={!geaendert || speichert}>
              {speichert ? 'Speichert …' : 'Speichern'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AngabenRow({ profil }: { profil: ReisekostenProfil }) {
  const [open, setOpen] = useState(false);
  const zeilen = angabenZeilen(profil);
  return (
    <SettingsListRow
      id="reisekosten.angaben"
      mark={<PiIdentificationCard className="size-4" />}
      name={getSettingsEntry('reisekosten.angaben').title}
      wrapName
      meta={
        zeilen.length > 0
          ? zeilen.map((z) => (
              <span key={z} className="block">
                {z}
              </span>
            ))
          : 'Noch nicht ausgefüllt'
      }
      actions={
        <>
          <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
            {zeilen.length > 0 ? 'Bearbeiten' : 'Ausfüllen'}
          </Button>
          {/* Mounted per opening, so the form starts from the saved profile every time. */}
          {open && <AngabenDialog gespeichert={profil} open={open} onOpenChange={setOpen} />}
        </>
      }
    />
  );
}

const maskiereIban = (iban: string) => {
  const kompakt = iban.replace(/\s+/g, '');
  return kompakt.length > 8 ? `${kompakt.slice(0, 4)} •••• ${kompakt.slice(-4)}` : kompakt;
};

function BankDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const id = useId();
  const bank = usePrivatStore((s) => s.daten);
  const setBank = usePrivatStore((s) => s.setDaten);
  const [iban, setIban] = useState(bank.iban);
  const [bic, setBic] = useState(bank.bic);

  const speichern = (e: React.FormEvent) => {
    e.preventDefault();
    setBank({ iban: iban.trim(), bic: bic.trim() });
    toast.success('Bankverbindung gespeichert.');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={speichern} className="flex flex-col gap-sm">
          <DialogHeader>
            <DialogTitle>Bankverbindung</DialogTitle>
            <DialogDescription className="flex items-start gap-2">
              <PiLockSimple aria-hidden className="mt-0.5 size-4 shrink-0" />
              Bleibt nur in diesem Browser. Im Chat bleibt die IBAN leer: trag sie auf dem Ausdruck
              von Hand ein.
            </DialogDescription>
          </DialogHeader>
          <Field id={`${id}-iban`} label="IBAN" value={iban} onChange={setIban} />
          <Field id={`${id}-bic`} label="BIC" value={bic} onChange={setBic} className="sm:w-1/2" />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Abbrechen
            </Button>
            <Button type="submit" disabled={iban === bank.iban && bic === bank.bic}>
              Speichern
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function BankRow() {
  const [open, setOpen] = useState(false);
  const bank = usePrivatStore((s) => s.daten);
  const muster = istMusterIban(bank.iban);
  return (
    <SettingsListRow
      id="reisekosten.bankverbindung"
      mark={<PiBank className="size-4" />}
      name="Bankverbindung"
      badge={muster ? { label: 'Musterdaten', tone: 'neutral' } : undefined}
      meta={
        bank.iban
          ? `${maskiereIban(bank.iban)}${bank.bic ? ` · ${bank.bic}` : ''} · nur in diesem Browser`
          : 'Nicht hinterlegt · bleibt nur in diesem Browser'
      }
      actions={
        <>
          <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
            {bank.iban && !muster ? 'Bearbeiten' : 'Hinterlegen'}
          </Button>
          {open && <BankDialog open={open} onOpenChange={setOpen} />}
        </>
      }
    />
  );
}

export default function ReisekostenTab() {
  const { data, isPending, isError } = useReisekostenProfil();

  if (isPending) return <SettingsFormSkeleton />;

  const profil = data ?? LEERES_PROFIL;
  return (
    <SettingsSection
      title="Reisekosten"
      description="Der Grünerator trägt diese Angaben in jede Reisekostenabrechnung ein, im Chat wie unter Reisekosten."
    >
      {isError ? (
        <p className="m-0 py-md text-sm text-grey-500">
          Deine Angaben konnten nicht geladen werden.
        </p>
      ) : (
        <SettingsList>
          <AngabenRow profil={profil} />
          <BankRow />
          <ReisekostenGliederungRow profil={profil} />
          <SettingsListRow
            id="reisekosten.abrechnungen"
            mark={<PiReceipt className="size-4" />}
            name={getSettingsEntry('reisekosten.abrechnungen').title}
            meta="Auch die im Chat erstellten"
            actions={
              <Button
                asChild
                size="sm"
                variant="outline"
                onClick={() => useSettingsDialogStore.getState().close()}
              >
                <Link to="/reisekosten">Öffnen</Link>
              </Button>
            }
          />
        </SettingsList>
      )}
    </SettingsSection>
  );
}
