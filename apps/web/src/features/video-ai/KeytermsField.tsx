/** Optional "Namen und Orte" on the start page, so the captions spell them right. */
import { FieldError, Textarea } from '@gruenerator/ui';
import { type RefObject, useId, useRef, useState } from 'react';

import { parseKeyterms } from './keyterms';

export function useKeyterms() {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState('');
  const [checked, setChecked] = useState(false);
  const { terms, error } = parseKeyterms(value);
  return {
    field: {
      ref,
      value,
      error: checked ? error : null,
      onChange: setValue,
      onBlur: () => setChecked(true),
    },
    /** What goes into the body; absent when nothing was typed. */
    body: terms.length > 0 ? { keyterms: terms } : {},
    /** False when a limit is exceeded; the message then shows and the field has the focus. */
    check: () => {
      setChecked(true);
      if (error) ref.current?.focus();
      return error === null;
    },
  };
}

export function KeytermsField({
  ref,
  value,
  error,
  onChange,
  onBlur,
}: {
  ref: RefObject<HTMLTextAreaElement | null>;
  value: string;
  error: string | null;
  onChange: (value: string) => void;
  onBlur: () => void;
}) {
  const id = useId();
  return (
    <div className="w-full max-w-[600px]">
      <label htmlFor={`${id}-terms`} className="font-medium text-foreground-heading">
        Namen und Orte <span className="font-normal">(freiwillig)</span>
      </label>
      <p id={`${id}-hint`} className="mb-xs text-sm text-foreground">
        Damit die Untertitel sie richtig schreiben, z. B. Alfter, Bornheim
      </p>
      <Textarea
        ref={ref}
        id={`${id}-terms`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        aria-invalid={error !== null}
        aria-describedby={error === null ? `${id}-hint` : `${id}-hint ${id}-error`}
      />
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}
