/**
 * Manage the letterheads used for PDF exports, inside Einstellungen → Reisen &
 * Briefe. The list only shows each letterhead; adding and editing happen in a
 * dialog, like the Reisekosten rows above it.
 *
 * A list rather than one set of fields: writing for a Kreisverband and a
 * Fraktion means two Absender, and the export picks between them. Exactly one
 * is the default, which is what the export preselects.
 */

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  toast,
  useConfirm,
} from '@gruenerator/ui';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { useTrashUndoToast } from '../../trash/trashUndoToast';
import { SettingsList, SettingsListRow } from '../components/SettingsListRow';
import SettingsSection from '../components/SettingsSection';
import { SettingsCardsSkeleton } from '../components/SettingsSkeleton';
import {
  letterheadApi,
  letterheadsQuery,
  LETTERHEADS_QUERY_KEY,
  type Letterhead,
  type LetterheadDispatchMode,
  type LetterheadInput,
} from '../letterheadApi';

export const prefetch = (queryClient: QueryClient) => {
  void queryClient.prefetchQuery(letterheadsQuery);
};

const FIELD =
  'w-full rounded-md border border-grey-500 bg-input-bg p-sm text-sm text-foreground placeholder:text-grey-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-grey-500';
const LABEL = 'text-xs font-medium text-grey-600 dark:text-grey-300';

const EMPTY: LetterheadInput = {
  label: '',
  organization: '',
  address: '',
  dispatch_mode: 'fensterkuvert',
  show_return_line: true,
  show_fold_marks: true,
};

/**
 * Die Brief-Geometrie folgt DIN 5008 und gilt für jeden Versanddienst. Was sich
 * zwischen ihnen unterscheidet, steht hier — deshalb ist es einstellbar und
 * keine Konstante im Renderer.
 */
const DISPATCH_MODES: { value: LetterheadDispatchMode; label: string; hint: string }[] = [
  {
    value: 'fensterkuvert',
    label: 'Fensterkuvert',
    hint: 'Freimachung kommt aufs Kuvert. Das Blatt darf oben rechts bedruckt sein.',
  },
  {
    value: 'direktfrankierung',
    label: 'Direkt aufs Blatt frankiert',
    hint: 'Oben rechts bleiben 74 × 40 mm für Freimachung und Matchcode frei.',
  },
];

function Checkbox({
  id,
  checked,
  label,
  hint,
  onChange,
}: {
  id: string;
  checked: boolean;
  label: string;
  hint: string;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-start gap-xs">
      <input
        id={id}
        type="checkbox"
        className="mt-1"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <label htmlFor={id} className="flex flex-col">
        <span className="text-sm text-foreground">{label}</span>
        <span className="text-xs text-grey-500 dark:text-grey-400">{hint}</span>
      </label>
    </div>
  );
}

function LetterheadDialog({
  initial,
  letterhead,
  title,
  submitLabel,
  onCancel,
  onSubmit,
  isPending,
}: {
  initial: LetterheadInput;
  /** The saved letterhead when editing; its stationery is managed in the dialog too. */
  letterhead?: Letterhead;
  title: string;
  submitLabel: string;
  onCancel: () => void;
  onSubmit: (input: LetterheadInput) => void;
  isPending: boolean;
}) {
  const [label, setLabel] = useState(initial.label);
  const [organization, setOrganization] = useState(initial.organization ?? '');
  const [address, setAddress] = useState(initial.address ?? '');
  const [dispatchMode, setDispatchMode] = useState<LetterheadDispatchMode>(
    initial.dispatch_mode ?? 'fensterkuvert'
  );
  const [returnLine, setReturnLine] = useState(initial.show_return_line ?? true);
  const [foldMarks, setFoldMarks] = useState(initial.show_fold_marks ?? true);

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Absender, Versandweg und Briefpapier für den PDF-Export.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-sm">
          <div className="flex flex-col gap-xs">
            <label className={LABEL} htmlFor="lh-label">
              Name
            </label>
            <input
              id="lh-label"
              className={FIELD}
              value={label}
              maxLength={80}
              // The picker shows this, so it has to say which one it is — the
              // organisation alone is ambiguous with two addresses.
              placeholder="z.B. 'KV Musterstadt' oder 'Fraktion im Rat'"
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-xs">
            <label className={LABEL} htmlFor="lh-org">
              Organisation
            </label>
            <input
              id="lh-org"
              className={FIELD}
              autoComplete="organization"
              value={organization}
              maxLength={120}
              onChange={(e) => setOrganization(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-xs">
            <label className={LABEL} htmlFor="lh-address">
              Adresse
            </label>
            <textarea
              id="lh-address"
              autoComplete="street-address"
              className={`${FIELD} resize-y`}
              rows={3}
              maxLength={300}
              value={address}
              placeholder={'Musterweg 1\n12345 Musterstadt'}
              aria-describedby="lh-address-hint"
              onChange={(e) => setAddress(e.target.value)}
            />
            <p id="lh-address-hint" className="m-0 text-xs text-grey-500 dark:text-grey-400">
              Eine Zeile je Adresszeile, höchstens drei. Dein Anzeigename wird automatisch ergänzt.
            </p>
          </div>
          <fieldset className="m-0 flex flex-col gap-xs border-0 p-0">
            <legend className={LABEL}>Versandweg</legend>
            {DISPATCH_MODES.map((mode) => (
              <div key={mode.value} className="flex items-start gap-xs">
                <input
                  id={`lh-dispatch-${mode.value}`}
                  type="radio"
                  className="mt-1"
                  name="lh-dispatch"
                  value={mode.value}
                  checked={dispatchMode === mode.value}
                  onChange={() => setDispatchMode(mode.value)}
                />
                <label htmlFor={`lh-dispatch-${mode.value}`} className="flex flex-col">
                  <span className="text-sm text-foreground">{mode.label}</span>
                  <span className="text-xs text-grey-500 dark:text-grey-400">{mode.hint}</span>
                </label>
              </div>
            ))}
          </fieldset>

          <Checkbox
            id="lh-return-line"
            checked={returnLine}
            label="Rücksendeangabe im Sichtfenster"
            hint="Kleine Absenderzeile über der Anschrift. Aus, wenn dein Briefbogen sie schon trägt."
            onChange={setReturnLine}
          />
          <Checkbox
            id="lh-fold-marks"
            checked={foldMarks}
            label="Falz- und Lochmarken"
            hint="Hilfsstriche zum Falten. Beim Druck über einen Dienstleister überflüssig."
            onChange={setFoldMarks}
          />

          {letterhead && <StationeryField letterhead={letterhead} />}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Abbrechen
          </Button>
          <Button
            type="button"
            disabled={!label.trim() || isPending}
            onClick={() =>
              onSubmit({
                label: label.trim(),
                organization,
                address,
                dispatch_mode: dispatchMode,
                show_return_line: returnLine,
                show_fold_marks: foldMarks,
              })
            }
          >
            {isPending ? 'Wird gespeichert…' : submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Eigener Briefbogen je Briefkopf.
 *
 * Wird beim Rendern UNTER den Brieftext gelegt. Trägt er Logo und Absender,
 * zeichnet der Renderer beides nicht noch einmal darüber — deshalb der Hinweis
 * direkt am Feld statt in einer Doku, die niemand aufschlägt.
 */
function StationeryField({ letterhead }: { letterhead: Letterhead }) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const invalidate = () => queryClient.invalidateQueries({ queryKey: LETTERHEADS_QUERY_KEY });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => letterheadApi.uploadStationery(letterhead.id, file),
    onSuccess: async () => {
      await invalidate();
    },
    onError: () => toast.error('Briefpapier konnte nicht hochgeladen werden.'),
  });

  const removeMutation = useMutation({
    mutationFn: () => letterheadApi.removeStationery(letterhead.id),
    onSuccess: async () => {
      await invalidate();
    },
    onError: () => toast.error('Briefpapier konnte nicht entfernt werden.'),
  });

  return (
    <div className="flex flex-wrap items-center gap-xs">
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        accept="application/pdf,image/png,image/jpeg"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) uploadMutation.mutate(file);
          // Zurücksetzen, sonst löst dieselbe Datei kein change mehr aus.
          e.target.value = '';
        }}
      />
      <span className="text-xs text-grey-500 dark:text-grey-400">
        {letterhead.stationery_file
          ? 'Eigenes Briefpapier hinterlegt — Logo und Absenderblock werden nicht zusätzlich gedruckt.'
          : 'Kein eigenes Briefpapier — es gilt das Grünen-Layout.'}
      </span>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={uploadMutation.isPending}
        onClick={() => inputRef.current?.click()}
      >
        {letterhead.stationery_file ? 'Ersetzen' : 'Briefpapier hochladen'}
      </Button>
      {letterhead.stationery_file && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={removeMutation.isPending}
          onClick={() => removeMutation.mutate()}
        >
          Entfernen
        </Button>
      )}
    </div>
  );
}

const LetterheadsSection = () => {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const showTrashUndo = useTrashUndoToast();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  const { data: letterheads = [], isLoading } = useQuery(letterheadsQuery);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: LETTERHEADS_QUERY_KEY });

  const createMutation = useMutation({
    mutationFn: (input: LetterheadInput) => letterheadApi.create(input),
    onSuccess: async () => {
      setIsAdding(false);
      await invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<LetterheadInput> }) =>
      letterheadApi.update(id, input),
    onSuccess: async () => {
      setEditingId(null);
      await invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => letterheadApi.remove(id),
    onSuccess: () => invalidate(),
    onError: (error: Error) => toast.error(error.message),
  });

  if (isLoading) return <SettingsCardsSkeleton cards={2} />;

  const editing = letterheads.find((lh) => lh.id === editingId) ?? null;

  return (
    <SettingsSection
      title="Briefköpfe"
      description="Absenderangaben, Versandweg und eigener Briefbogen für den PDF-Export. Beim Export wählst du aus, welcher davon oben links erscheint."
      aside={
        <>
          <span className="text-sm tabular-nums text-grey-600 dark:text-grey-400">
            {letterheads.length}
          </span>
          <Button type="button" size="sm" variant="outline" onClick={() => setIsAdding(true)}>
            Hinzufügen
          </Button>
        </>
      }
    >
      <SettingsList isEmpty={letterheads.length === 0} empty="Noch kein Briefkopf angelegt.">
        {letterheads.map((lh: Letterhead) => (
          <SettingsListRow
            key={lh.id}
            mark={lh.label.trim().charAt(0).toUpperCase()}
            name={lh.label}
            badge={lh.is_default ? { label: 'Standard' } : undefined}
            meta={
              <>
                <div className="whitespace-pre-line">
                  {[lh.organization, lh.address].filter(Boolean).join('\n')}
                </div>
                <div className="mt-xs">
                  {lh.dispatch_mode === 'direktfrankierung'
                    ? 'Direkt aufs Blatt frankiert'
                    : 'Fensterkuvert'}
                  {!lh.show_return_line && ' · ohne Rücksendeangabe'}
                  {!lh.show_fold_marks && ' · ohne Falzmarken'}
                  {lh.stationery_file && ' · eigenes Briefpapier'}
                </div>
              </>
            }
            actions={
              <>
                {!lh.is_default && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      updateMutation.mutate({ id: lh.id, input: { is_default: true } })
                    }
                  >
                    Als Standard
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setEditingId(lh.id)}
                >
                  Bearbeiten
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    // Deleting the default silently promotes another one, so ask first.
                    const trashed = `„${lh.label}“ wird in den Papierkorb verschoben und kann 30 Tage lang wiederhergestellt werden.`;
                    void confirm({
                      title: `„${lh.label}" löschen?`,
                      description: lh.is_default
                        ? `${trashed} Das ist dein Standard-Briefkopf; ein anderer wird zum Standard.`
                        : trashed,
                    }).then((confirmed) => {
                      if (!confirmed) return;
                      deleteMutation.mutate(lh.id, {
                        onSuccess: () =>
                          showTrashUndo({
                            kind: 'user_letterhead',
                            id: lh.id,
                            title: lh.label,
                          }),
                      });
                    });
                  }}
                >
                  Löschen
                </Button>
              </>
            }
          />
        ))}
      </SettingsList>

      {editing && (
        <LetterheadDialog
          key={editing.id}
          title="Briefkopf bearbeiten"
          letterhead={editing}
          initial={{
            label: editing.label,
            organization: editing.organization ?? '',
            address: editing.address ?? '',
            dispatch_mode: editing.dispatch_mode,
            show_return_line: editing.show_return_line,
            show_fold_marks: editing.show_fold_marks,
          }}
          submitLabel="Speichern"
          isPending={updateMutation.isPending}
          onCancel={() => setEditingId(null)}
          onSubmit={(input) => updateMutation.mutate({ id: editing.id, input })}
        />
      )}

      {isAdding && (
        <LetterheadDialog
          title="Briefkopf hinzufügen"
          initial={EMPTY}
          submitLabel="Anlegen"
          isPending={createMutation.isPending}
          onCancel={() => setIsAdding(false)}
          onSubmit={(input) => createMutation.mutate(input)}
        />
      )}
    </SettingsSection>
  );
};

export default LetterheadsSection;
