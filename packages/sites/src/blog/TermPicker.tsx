import { type SiteTerm, type SiteTermKind } from '@gruenerator/contracts';
import { Input } from '@gruenerator/ui';
import { useId, useState } from 'react';
import { FiX } from 'react-icons/fi';

interface TermPickerProps {
  kind: SiteTermKind;
  label: string;
  /** Names on the article; a new name becomes a term when the article is saved. */
  value: string[];
  onChange: (names: string[]) => void;
  /** The site's terms of this kind, offered while typing. */
  known: readonly SiteTerm[];
  max: number;
  disabled?: boolean;
}

const sameName = (a: string, b: string) => a.localeCompare(b, 'de', { sensitivity: 'base' }) === 0;

/** Chips for the names on an article and a field that offers the site's existing ones. */
export function TermPicker({
  kind,
  label,
  value,
  onChange,
  known,
  max,
  disabled = false,
}: TermPickerProps) {
  const [draft, setDraft] = useState('');
  const inputId = useId();
  const listId = useId();
  const full = value.length >= max;

  const add = (raw: string) => {
    const name = raw.trim();
    setDraft('');
    if (!name || full || value.some((existing) => sameName(existing, name))) return;
    // Spelled like an existing term, it is that term.
    onChange([...value, known.find((term) => sameName(term.name, name))?.name ?? name]);
  };

  return (
    <div>
      <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-foreground">
        {label}
      </label>
      {value.length > 0 && (
        <ul className="mb-xs flex flex-wrap gap-xs" aria-label={label}>
          {value.map((name) => (
            <li
              key={name}
              className="flex items-center gap-1 rounded-full bg-grey-100 py-0.5 pl-2.5 pr-1 text-sm text-foreground dark:bg-grey-800"
            >
              {kind === 'tag' ? `#${name}` : name}
              {!disabled && (
                <button
                  type="button"
                  onClick={() => onChange(value.filter((existing) => existing !== name))}
                  aria-label={`${name} entfernen`}
                  className="flex size-6 items-center justify-center rounded-full text-grey-600 hover:bg-grey-200 hover:text-foreground dark:text-grey-400 dark:hover:bg-grey-700"
                >
                  <FiX aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Input
        id={inputId}
        list={listId}
        value={draft}
        disabled={disabled || full}
        placeholder={
          full
            ? `Höchstens ${max}`
            : kind === 'category'
              ? 'Kategorie hinzufügen'
              : 'Schlagwort hinzufügen'
        }
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ',') {
            event.preventDefault();
            add(draft);
          }
        }}
        onBlur={() => add(draft)}
      />
      <datalist id={listId}>
        {known
          .filter((term) => !value.some((name) => sameName(name, term.name)))
          .map((term) => (
            <option key={term.id} value={term.name} />
          ))}
      </datalist>
    </div>
  );
}
