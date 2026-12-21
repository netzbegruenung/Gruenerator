/**
 * Einstellungen → Reisekosten → Gliederung (experimental): which Gliederung's
 * form and rates the chat uses, and where that form comes from. The row shows
 * the choice; picking another Gliederung and uploading a form happen in a dialog.
 */
import {
  type ReisekostenProfil,
  type ReisekostenVorgabe,
  type ReisekostenVorgabenResponse,
} from '@gruenerator/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Label,
  useAnnouncement,
} from '@gruenerator/ui';
import { useId, useState } from 'react';
import { PiMapPin } from 'react-icons/pi';

import { dateiUrl, useGliederungWaehlen, useVorgaben } from '../../reisekosten/vorgaben';
import { SettingsListRow } from '../components/SettingsListRow';

import ReisekostenVorgabeEditor, { SaetzeLesen } from './ReisekostenVorgabeEditor';

function Fehler({ children }: { children: string }) {
  useAnnouncement(children, 'assertive');
  return <p className="m-0 text-sm text-red-700 dark:text-red-300">{children}</p>;
}

const gliederungName = (data: ReisekostenVorgabenResponse) =>
  data.gliederungen.find((g) => g.id === data.gliederung)?.name ?? null;

/** Where the form the chat fills in comes from, in one short line. */
function formularQuelle(data: ReisekostenVorgabenResponse): string {
  switch (data.aktiv) {
    case 'eingebaut':
      return 'Formular des Landesverbands NRW (eingebaut)';
    case 'landesverband':
      return `Formular von ${gliederungName(data) ?? 'deiner Gliederung'}`;
    case 'eigene':
      return 'Dein eigenes Formular';
    case 'keine':
      return 'Noch kein Formular hinterlegt';
  }
}

function GliederungDialog({
  data,
  profil,
  open,
  onOpenChange,
}: {
  data: ReisekostenVorgabenResponse;
  profil: ReisekostenProfil;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const id = useId();
  const waehlen = useGliederungWaehlen();
  const name = gliederungName(data) ?? 'Deine Gliederung';
  const landesverband: ReisekostenVorgabe | null = data.landesverband;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Gliederung</DialogTitle>
          <DialogDescription>
            Der Grünerator füllt im Chat das Formular deiner Gliederung aus und rechnet mit deren
            Sätzen. Experimentell: prüfe die Datei vor dem Einreichen.
          </DialogDescription>
        </DialogHeader>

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
        {waehlen.isError && <Fehler>{waehlen.error.message}</Fehler>}

        <div className="divide-y divide-grey-200 dark:divide-grey-800">
          {data.aktiv === 'eingebaut' && (
            <p className="m-0 py-3.5 text-sm text-foreground">
              Das Formular des Landesverbands NRW ist eingebaut.
            </p>
          )}

          {data.aktiv === 'landesverband' && landesverband && !data.darfGliederungBearbeiten && (
            <div className="py-3.5 text-sm text-foreground">
              <p className="m-0">
                {name} hat sein Formular hinterlegt: {landesverband.formular?.name}{' '}
                {landesverband.formular && (
                  <a href={dateiUrl('gliederung')} download className="underline">
                    Herunterladen
                  </a>
                )}
              </p>
              <SaetzeLesen vorgabe={landesverband} />
            </div>
          )}

          {data.gliederung && data.darfGliederungBearbeiten && (
            <ReisekostenVorgabeEditor
              ebene="gliederung"
              vorgabe={landesverband}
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
      </DialogContent>
    </Dialog>
  );
}

export default function ReisekostenGliederungRow({ profil }: { profil: ReisekostenProfil }) {
  const { data, isPending, isError } = useVorgaben();
  const [open, setOpen] = useState(false);

  const meta = isPending
    ? 'Lädt …'
    : isError || !data
      ? 'Die Gliederungen konnten nicht geladen werden.'
      : `${gliederungName(data) ?? 'Nicht gewählt'} · ${formularQuelle(data)}`;

  return (
    <SettingsListRow
      id="reisekosten.gliederung"
      mark={<PiMapPin className="size-4" />}
      name="Gliederung"
      badge={{ label: 'Experimentell' }}
      meta={meta}
      actions={
        data && (
          <>
            <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
              Ändern
            </Button>
            <GliederungDialog data={data} profil={profil} open={open} onOpenChange={setOpen} />
          </>
        )
      }
    />
  );
}
