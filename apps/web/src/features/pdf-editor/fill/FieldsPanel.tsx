import { type PdfBox, type PdfFieldDef, type PdfFieldState } from '@gruenerator/contracts';
import { PDF_LOCAL_ORIGIN } from '@gruenerator/contracts/pdf-editor-ydoc';
import { Button } from '@gruenerator/ui';
import { useMemo, useState } from 'react';

import { GeometryInput } from '../GeometryInput';
import {
  confirmAllFields,
  confirmField,
  moveFieldBox,
  setFieldValue,
  setSignature,
} from '../mutations/fields';
import { type SidebarPanelProps } from '../sidebarPanels';

import { MIN_FIELD_SIZE } from './FieldOverlay';
import {
  fieldStatus,
  nextField,
  orderFields,
  todayString,
  type FieldStatus,
} from './fieldProgress';
import { useFillStore } from './fillStore';
import { SignatureDialog } from './SignatureDialog';
import { signatureToStored } from './signatureImage';

const GROUPS: { status: FieldStatus; title: string }[] = [
  { status: 'check', title: 'Position prüfen' },
  { status: 'fill', title: 'Noch ausfüllen' },
  { status: 'done', title: 'Fertig' },
];

function FieldInput({
  def,
  state,
  readOnly,
  onValue,
  onBlur,
  onSign,
}: {
  def: PdfFieldDef;
  state: PdfFieldState | null;
  readOnly: boolean;
  onValue: (value: string) => void;
  onBlur: () => void;
  onSign: () => void;
}) {
  const value = state?.value ?? '';
  const id = `pdfe-field-${def.id}`;
  const common = {
    id,
    disabled: readOnly,
    onBlur,
    className: 'border border-grey-300 rounded p-xs bg-background w-full',
  };
  const setFocused = useFillStore.getState().setFocused;
  const focus = { onFocus: () => setFocused(def.id) };

  switch (def.kind) {
    case 'checkbox':
      return (
        <input
          {...common}
          {...focus}
          className=""
          type="checkbox"
          checked={value === 'true'}
          onChange={(e) => onValue(e.target.checked ? 'true' : 'false')}
        />
      );
    case 'dropdown':
    case 'radio':
      return (
        <select {...common} {...focus} value={value} onChange={(e) => onValue(e.target.value)}>
          <option value="">Bitte wählen</option>
          {def.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      );
    case 'signature':
      return (
        <Button
          type="button"
          id={id}
          variant="outline"
          size="sm"
          disabled={readOnly}
          onClick={onSign}
        >
          {value ? 'Unterschrift ändern' : 'Unterschreiben'}
        </Button>
      );
    default:
      return (
        <input
          {...common}
          {...focus}
          type="text"
          value={value}
          onChange={(e) => onValue(e.target.value)}
        />
      );
  }
}

/**
 * Lage und Größe eines selbst gesetzten Felds ohne Ziehen (WCAG 2.5.7): schreibt über
 * dieselbe `moveFieldBox`, die auch Ziehen und Pfeiltasten auf der Seite nutzen.
 */
function FieldGeometry({ def, onBox }: { def: PdfFieldDef; onBox: (box: PdfBox) => void }) {
  const { box } = def;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer">Position und Größe</summary>
      <div className="flex flex-col gap-xs pt-xs">
        <GeometryInput
          label="X"
          min={null}
          disabled={false}
          value={box.x}
          onCommit={(x) => onBox({ ...box, x })}
        />
        <GeometryInput
          label="Y"
          min={null}
          disabled={false}
          value={box.y}
          onCommit={(y) => onBox({ ...box, y })}
        />
        <GeometryInput
          label="Breite"
          min={MIN_FIELD_SIZE}
          disabled={false}
          value={box.w}
          onCommit={(w) => onBox({ ...box, w })}
        />
        <GeometryInput
          label="Höhe"
          min={MIN_FIELD_SIZE}
          disabled={false}
          value={box.h}
          onCommit={(h) => onBox({ ...box, h })}
        />
      </div>
    </details>
  );
}

export function FieldsPanel({ documentId, ydoc, edits, readOnly }: SidebarPanelProps) {
  const pendingIds = useFillStore((s) => s.pendingIds);
  const focusedId = useFillStore((s) => s.focusedFieldId);
  const [signing, setSigning] = useState<PdfFieldDef | null>(null);

  const defs = useMemo(() => orderFields(edits.fields, edits.pages), [edits.fields, edits.pages]);
  const statusOf = (d: PdfFieldDef) => fieldStatus(d, edits.fieldStates[d.id] ?? null, pendingIds);
  const byStatus = (s: FieldStatus) => defs.filter((d) => statusOf(d) === s);
  const checks = byStatus('check');
  const total = defs.length;
  const done = byStatus('done').length;
  const hasEmpty = byStatus('fill').length > 0;

  const jump = () => {
    const id = nextField(defs, edits.fieldStates, pendingIds, focusedId);
    if (!id) return;
    useFillStore.getState().reveal(id);
    document.getElementById(`pdfe-field-${id}`)?.focus();
  };

  const hint =
    checks.length > 0
      ? 'Dieses PDF hat keine ausfüllbaren Felder. Der Grünerator hat sie aus dem Layout erkannt – prüf kurz, ob die markierten Werte im richtigen Kasten stehen.'
      : hasEmpty
        ? 'Alle Positionen stimmen. Jetzt fehlt nur noch, was du selbst einträgst.'
        : 'Alles geprüft und ausgefüllt.';

  const typed = (def: PdfFieldDef, value: string) => {
    const store = useFillStore.getState();
    if (statusOf(def) === 'fill' || (edits.fieldStates[def.id]?.value ?? '') === '') {
      store.addPending(def.id);
    }
    setFieldValue(ydoc, def.id, value, PDF_LOCAL_ORIGIN);
  };

  if (total === 0) return <p className="text-sm text-grey-500">Keine Felder.</p>;

  return (
    <div className="flex flex-col gap-md">
      <div>
        <p className="font-semibold" id="pdfe-progress-label">
          {done} von {total} Feldern fertig
        </p>
        <div
          role="progressbar"
          aria-labelledby="pdfe-progress-label"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          className="h-2 rounded-full bg-grey-200 overflow-hidden mt-1"
        >
          <div
            className="h-full bg-primary-600"
            style={{ width: `${total ? (done / total) * 100 : 0}%` }}
          />
        </div>
        <p className="text-sm mt-xs">{hint}</p>
      </div>

      {(checks.length > 0 || hasEmpty) && (
        <Button type="button" size="sm" onClick={jump}>
          {checks.length > 0 ? 'Nächste Position prüfen' : 'Nächstes leeres Feld'}
        </Button>
      )}

      {!readOnly && checks.length > 1 && (
        <Button type="button" variant="outline" size="sm" onClick={() => confirmAllFields(ydoc)}>
          Alle {checks.length} Positionen bestätigen
        </Button>
      )}

      {GROUPS.map(({ status, title }) => {
        const list = byStatus(status);
        if (list.length === 0) return null;
        return (
          <section key={status} aria-labelledby={`pdfe-group-${status}`}>
            <h3 id={`pdfe-group-${status}`} className="text-sm font-semibold mb-xs">
              {title} · {list.length}
            </h3>
            <ul className="flex flex-col gap-sm list-none p-0 m-0">
              {list.map((def) => (
                <li
                  key={def.id}
                  className={`flex flex-col gap-xs p-xs rounded border ${
                    focusedId === def.id ? 'border-primary-600' : 'border-grey-200'
                  }`}
                >
                  <label htmlFor={`pdfe-field-${def.id}`} className="text-sm">
                    {def.label}
                  </label>
                  <FieldInput
                    def={def}
                    state={edits.fieldStates[def.id] ?? null}
                    readOnly={readOnly}
                    onValue={(v) => typed(def, v)}
                    onBlur={() => {
                      useFillStore.getState().removePending(def.id);
                      useFillStore.getState().setFocused(null);
                    }}
                    onSign={() => setSigning(def)}
                  />
                  <div className="flex flex-wrap gap-xs">
                    {def.kind === 'date' && !readOnly && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setFieldValue(ydoc, def.id, todayString(), PDF_LOCAL_ORIGIN);
                        }}
                      >
                        Heute
                      </Button>
                    )}
                    {status === 'check' && !readOnly && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => confirmField(ydoc, def.id)}
                      >
                        Position stimmt
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => useFillStore.getState().reveal(def.id)}
                    >
                      Auf der Seite zeigen
                    </Button>
                  </div>
                  {def.origin === 'anchor' && !readOnly && (
                    <FieldGeometry
                      def={def}
                      onBox={(box) => moveFieldBox(ydoc, def.id, box, { confirm: false })}
                    />
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <SignatureDialog
        open={!!signing}
        onClose={() => setSigning(null)}
        onConfirm={(result) => {
          const target = signing;
          setSigning(null);
          if (!target) return;
          void signatureToStored(documentId, result, target.box)
            .then((sig) => setSignature(ydoc, target.id, sig))
            .catch(async () => {
              const { toast } = await import('sonner');
              toast.error('Unterschrift konnte nicht gespeichert werden');
            });
        }}
      />
    </div>
  );
}
