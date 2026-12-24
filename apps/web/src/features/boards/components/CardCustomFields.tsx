import { type ReactNode, memo, useId, useMemo } from 'react';

import { FIELD_IDS } from '../types';

import type { CellValue, Field, Row, SelectOption } from '../types';

const SYSTEM_FIELD_IDS = new Set<string>(Object.values(FIELD_IDS));

/** Fields a person added in the board settings (or a template/import brought). */
export function customFieldsOf(fields: Field[]): Field[] {
  return fields
    .filter((f) => !SYSTEM_FIELD_IDS.has(f.id) && f.type !== 'checklist')
    .sort((a, b) => a.order - b.order);
}

interface CardCustomFieldsProps {
  fields: Field[];
  row: Row;
  onUpdateCell: (rowId: string, fieldId: string, value: CellValue) => void;
  rowClassName: string;
  labelClassName: string;
}

/**
 * Editors for the board's custom fields in the card detail panel. The settings
 * overlay only defines a field; without this section its value had no place to
 * be entered on a card.
 */
export const CardCustomFields = memo(function CardCustomFields({
  fields,
  row,
  onUpdateCell,
  rowClassName,
  labelClassName,
}: CardCustomFieldsProps) {
  const custom = useMemo(() => customFieldsOf(fields), [fields]);
  if (custom.length === 0) return null;

  return (
    <>
      {custom.map((field) => (
        <CustomFieldRow
          key={field.id}
          field={field}
          value={row.cells[field.id] ?? null}
          onChange={(value) => onUpdateCell(row.id, field.id, value)}
          rowClassName={rowClassName}
          labelClassName={labelClassName}
        />
      ))}
    </>
  );
});

const inputClass =
  'w-full rounded-md border border-grey-200 dark:border-grey-700 bg-transparent px-2 py-2.5 sm:py-1.5 text-sm outline-none hover:border-primary-500 focus:border-primary-500 placeholder:text-grey-400 dark:placeholder:text-grey-300';

interface CustomFieldRowProps {
  field: Field;
  value: CellValue;
  onChange: (value: CellValue) => void;
  rowClassName: string;
  labelClassName: string;
}

function CustomFieldRow({
  field,
  value,
  onChange,
  rowClassName,
  labelClassName,
}: CustomFieldRowProps) {
  const id = useId();
  const options = (field.typeOptions.options as SelectOption[] | undefined) ?? [];
  // Uncontrolled text inputs commit on blur; the key resets them when the cell
  // changes remotely.
  const textKey = `${field.id}:${String(value ?? '')}`;

  let editor: ReactNode;
  switch (field.type) {
    case 'checkbox':
      editor = (
        <input
          id={id}
          type="checkbox"
          checked={value === true}
          onChange={(e) => onChange(e.target.checked)}
          className="h-4 w-4 cursor-pointer accent-primary-600"
        />
      );
      break;
    case 'singleSelect':
      editor = (
        <select
          id={id}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value || null)}
          className={`${inputClass} cursor-pointer`}
        >
          <option value="">—</option>
          {options.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.name}
            </option>
          ))}
        </select>
      );
      break;
    case 'multiSelect': {
      const selected = Array.isArray(value) ? value : [];
      editor =
        options.length === 0 ? (
          <span className="text-sm text-muted-foreground">
            Noch keine Optionen – im Menü unter „Felder&nbsp;…“ anlegen.
          </span>
        ) : (
          <div role="group" aria-labelledby={`${id}-label`} className="flex flex-wrap gap-1.5">
            {options.map((opt) => {
              const on = selected.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    onChange(on ? selected.filter((s) => s !== opt.id) : [...selected, opt.id])
                  }
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-grey-200 bg-transparent px-2 py-1 text-xs font-medium text-foreground aria-pressed:border-primary-500 aria-pressed:bg-primary-50 aria-pressed:inset-ring-1 aria-pressed:inset-ring-primary-500 dark:border-grey-700 dark:aria-pressed:bg-primary-900/30 dark:aria-pressed:inset-ring-primary-400"
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: opt.color }}
                  />
                  {opt.name}
                </button>
              );
            })}
          </div>
        );
      break;
    }
    case 'date':
      editor = (
        <input
          id={id}
          type="date"
          value={typeof value === 'string' ? value.slice(0, 10) : ''}
          onChange={(e) => onChange(e.target.value || null)}
          className={inputClass}
        />
      );
      break;
    case 'number':
      editor = (
        <input
          key={textKey}
          id={id}
          type="number"
          defaultValue={typeof value === 'number' ? value : ''}
          onBlur={(e) => {
            const raw = e.target.value.trim();
            const next = raw === '' ? null : Number(raw);
            if (next !== value && !Number.isNaN(next)) onChange(next);
          }}
          className={inputClass}
        />
      );
      break;
    default:
      editor = (
        <input
          key={textKey}
          id={id}
          type={field.type === 'url' ? 'url' : 'text'}
          defaultValue={typeof value === 'string' ? value : ''}
          placeholder={field.type === 'url' ? 'https://…' : 'Leer'}
          onBlur={(e) => {
            const next = e.target.value.trim();
            if (next !== (value ?? '')) onChange(next || null);
          }}
          className={inputClass}
        />
      );
  }

  return (
    <div className={`${rowClassName} items-center max-sm:items-start`}>
      {field.type === 'multiSelect' ? (
        <span id={`${id}-label`} className={labelClassName}>
          {field.name}
        </span>
      ) : (
        <label htmlFor={id} className={labelClassName}>
          {field.name}
        </label>
      )}
      <div className="min-w-0 flex-1">{editor}</div>
    </div>
  );
}
