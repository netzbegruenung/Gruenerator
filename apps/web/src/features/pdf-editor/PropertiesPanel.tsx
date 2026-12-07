import { type PdfItem } from '@gruenerator/contracts';
import { Button } from '@gruenerator/ui';
import { useState } from 'react';

import { itemBounds } from './itemBounds';
import { duplicateItem, moveItemZ, removeItem, translateItem, updateItem } from './mutations/items';
import { MIN_SIZE } from './OverlayLayer';
import { usePdfItemUiStore, type PdfShapeKind } from './pdfItemUiStore';
import { usePdfUiStore } from './pdfUiStore';

import type { SidebarPanelProps } from './sidebarPanels';

const SHAPE_LABELS: Record<PdfShapeKind, string> = {
  rect: 'Rechteck',
  ellipse: 'Ellipse',
  line: 'Linie',
  arrow: 'Pfeil',
};

const colorOf = (item: PdfItem): string | null => {
  switch (item.type) {
    case 'text':
    case 'highlight':
    case 'ink':
      return item.color;
    case 'shape':
      return item.stroke;
    default:
      return null;
  }
};

const section = 'flex flex-col gap-xs py-sm border-b border-grey-200 dark:border-grey-700';
const heading = 'text-xs font-semibold uppercase tracking-wide text-grey-600 dark:text-grey-400';

/** Applies on blur or Enter, so typing "12" never passes through a clamped "1". */
function FontSizeInput({
  value,
  disabled,
  onCommit,
}: {
  value: number;
  disabled: boolean;
  onCommit: (size: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  // An outside change (undo, a collaborator) replaces the draft.
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setDraft(String(value));
  }
  const commit = () => {
    const size = Math.min(96, Math.max(6, Math.round(Number(draft)) || 0));
    if (size < 6) {
      setDraft(String(value));
      return;
    }
    setDraft(String(size));
    if (size !== value) onCommit(size);
  };
  return (
    <input
      type="number"
      aria-label="Schriftgröße"
      min={6}
      max={96}
      disabled={disabled}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
      }}
      className="w-16"
    />
  );
}

/**
 * Typed alternative to dragging and corner handles (WCAG 2.5.7): the same `updateItem` writes
 * the drag does. Values are PDF points, applied on blur or Enter like the font size.
 */
function GeometryInput({
  label,
  value,
  min,
  disabled,
  onCommit,
}: {
  label: string;
  value: number;
  min: number | null;
  disabled: boolean;
  onCommit: (value: number) => void;
}) {
  const shown = String(Math.round(value * 100) / 100);
  const [draft, setDraft] = useState(shown);
  const [seen, setSeen] = useState(shown);
  if (seen !== shown) {
    setSeen(shown);
    setDraft(shown);
  }
  const commit = () => {
    const n = Number(draft);
    if (draft.trim() === '' || !Number.isFinite(n)) {
      setDraft(shown);
      return;
    }
    const next = min === null ? n : Math.max(min, n);
    setDraft(String(Math.round(next * 100) / 100));
    if (next !== value) onCommit(next);
  };
  return (
    <label className="flex items-center gap-xs text-sm">
      <span className="w-14">{label}</span>
      <input
        type="number"
        aria-label={`${label} in Punkt`}
        min={min ?? undefined}
        step={1}
        disabled={disabled}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
        }}
        className="w-20"
      />
      <span aria-hidden="true" className="text-muted-foreground">
        pt
      </span>
    </label>
  );
}

/** Properties of the selected items (Variante C). */
export function PropertiesPanel({ ydoc, edits, readOnly }: SidebarPanelProps) {
  const selection = usePdfUiStore((s) => s.selection);
  const setSelection = usePdfUiStore((s) => s.setSelection);
  const setShapeKind = usePdfItemUiStore((s) => s.setShapeKind);
  const items = edits.items.filter((i) => selection.includes(i.id));
  const texts = items.filter((i): i is Extract<PdfItem, { type: 'text' }> => i.type === 'text');
  const shapes = items.filter((i): i is Extract<PdfItem, { type: 'shape' }> => i.type === 'shape');
  const colored = items.filter((i) => colorOf(i) !== null);
  const stroked = items.filter((i) => i.type === 'ink' || i.type === 'shape');

  if (items.length === 0) {
    return (
      <div data-pdfe-keep-selection className="p-md text-sm text-grey-600 dark:text-grey-400">
        <p>Nichts ausgewählt. Klick ein Element auf der Seite an oder wähl oben ein Werkzeug.</p>
      </div>
    );
  }

  if (items.every((i) => i.type === 'redact')) {
    return (
      <div data-pdfe-keep-selection className="px-md flex flex-col">
        <section className={section}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={readOnly}
            onClick={() => {
              items.forEach((i) => removeItem(ydoc, i.id));
              setSelection([]);
            }}
          >
            Löschen
          </Button>
        </section>
      </div>
    );
  }

  const apply = (fn: (item: PdfItem) => void) => items.forEach(fn);
  const sole = items.length === 1 ? items[0] : null;
  const soleBounds = sole ? itemBounds(sole) : null;
  const firstText = texts[0];

  return (
    <div data-pdfe-keep-selection className="px-md flex flex-col">
      {texts.length > 0 && firstText && (
        <section className={section} aria-labelledby="pdfe-prop-font">
          <h3 id="pdfe-prop-font" className={heading}>
            Schrift
          </h3>
          <div className="flex items-center gap-sm">
            <select aria-label="Schriftart" disabled value="PT Sans" onChange={() => undefined}>
              <option>PT Sans</option>
            </select>
            <FontSizeInput
              key={firstText.id}
              value={firstText.fontSize}
              disabled={readOnly}
              onCommit={(size) => texts.forEach((t) => updateItem(ydoc, t.id, { fontSize: size }))}
            />
          </div>
          <div className="flex gap-xs" role="group" aria-label="Textstil">
            {(
              [
                ['bold', 'F', 'Fett'],
                ['italic', 'K', 'Kursiv'],
                ['underline', 'U', 'Unterstrichen'],
              ] as const
            ).map(([key, short, label]) => (
              <Button
                key={key}
                type="button"
                variant={firstText[key] ? 'default' : 'outline'}
                size="icon-sm"
                aria-pressed={firstText[key]}
                aria-label={label}
                // The export has no bold-italic face, so the two exclude each other.
                disabled={
                  readOnly ||
                  (key === 'bold' && firstText.italic && !firstText.bold) ||
                  (key === 'italic' && firstText.bold && !firstText.italic)
                }
                onClick={() => {
                  const next = !firstText[key];
                  texts.forEach((t) => updateItem(ydoc, t.id, { [key]: next }));
                }}
              >
                {short}
              </Button>
            ))}
          </div>
        </section>
      )}

      {colored.length > 0 && (
        <section className={section}>
          <label className={heading} htmlFor="pdfe-prop-color">
            Farbe
          </label>
          <input
            id="pdfe-prop-color"
            type="color"
            disabled={readOnly}
            value={colorOf(colored[0]) ?? '#000000'}
            onChange={(e) =>
              colored.forEach((i) =>
                updateItem(
                  ydoc,
                  i.id,
                  i.type === 'shape' ? { stroke: e.target.value } : { color: e.target.value }
                )
              )
            }
          />
        </section>
      )}

      {stroked.length > 0 && (
        <section className={section}>
          <label className={heading} htmlFor="pdfe-prop-width">
            Stärke
          </label>
          <input
            id="pdfe-prop-width"
            type="number"
            min={0.5}
            max={20}
            step={0.5}
            disabled={readOnly}
            value={stroked[0].type === 'ink' || stroked[0].type === 'shape' ? stroked[0].width : 1}
            onChange={(e) => {
              const width = Number(e.target.value);
              if (!(width >= 0.5 && width <= 20)) return;
              stroked.forEach((i) => updateItem(ydoc, i.id, { width }));
            }}
            className="w-16"
          />
        </section>
      )}

      {shapes.length > 0 && (
        <section className={section}>
          <label className={heading} htmlFor="pdfe-prop-shape">
            Form
          </label>
          <select
            id="pdfe-prop-shape"
            disabled={readOnly}
            value={shapes[0].shape}
            onChange={(e) => {
              const shape = e.target.value as PdfShapeKind;
              setShapeKind(shape);
              shapes.forEach((s) => updateItem(ydoc, s.id, { shape }));
            }}
          >
            {(Object.keys(SHAPE_LABELS) as PdfShapeKind[]).map((k) => (
              <option key={k} value={k}>
                {SHAPE_LABELS[k]}
              </option>
            ))}
          </select>
        </section>
      )}

      {sole && soleBounds && (
        <section className={section} aria-labelledby="pdfe-prop-position">
          <h3 id="pdfe-prop-position" className={heading}>
            Position und Größe
          </h3>
          <GeometryInput
            key={`${sole.id}-x`}
            label="X"
            min={null}
            disabled={readOnly}
            value={soleBounds.x}
            onCommit={(x) => updateItem(ydoc, sole.id, translateItem(sole, x - soleBounds.x, 0))}
          />
          <GeometryInput
            key={`${sole.id}-y`}
            label="Y"
            min={null}
            disabled={readOnly}
            value={soleBounds.y}
            onCommit={(y) => updateItem(ydoc, sole.id, translateItem(sole, 0, y - soleBounds.y))}
          />
          {(sole.type === 'text' || sole.type === 'shape' || sole.type === 'image') && (
            <>
              <GeometryInput
                key={`${sole.id}-w`}
                label="Breite"
                min={MIN_SIZE}
                disabled={readOnly}
                value={sole.box.w}
                onCommit={(w) => updateItem(ydoc, sole.id, { box: { ...sole.box, w } })}
              />
              <GeometryInput
                key={`${sole.id}-h`}
                label="Höhe"
                min={MIN_SIZE}
                disabled={readOnly}
                value={sole.box.h}
                onCommit={(h) => updateItem(ydoc, sole.id, { box: { ...sole.box, h } })}
              />
            </>
          )}
        </section>
      )}

      <section className={section} aria-labelledby="pdfe-prop-arrange">
        <h3 id="pdfe-prop-arrange" className={heading}>
          Anordnen
        </h3>
        <div className="flex gap-xs">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={readOnly}
            onClick={() => apply((i) => moveItemZ(ydoc, i.id, 'front'))}
          >
            Nach vorn
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={readOnly}
            onClick={() => apply((i) => moveItemZ(ydoc, i.id, 'back'))}
          >
            Nach hinten
          </Button>
        </div>
      </section>

      <section className={section}>
        <div className="flex gap-xs">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={readOnly}
            onClick={() => {
              const copies = items
                .map((i) => duplicateItem(ydoc, i.id))
                .filter((id): id is string => id !== null);
              if (copies.length > 0) setSelection(copies);
            }}
          >
            Duplizieren
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={readOnly}
            onClick={() => {
              apply((i) => removeItem(ydoc, i.id));
              setSelection([]);
            }}
          >
            Löschen
          </Button>
        </div>
      </section>
    </div>
  );
}
