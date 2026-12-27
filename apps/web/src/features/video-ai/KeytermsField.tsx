/** Optional "Namen und Orte", so the captions spell them right. */
import { FieldError, Input } from '@gruenerator/ui';
import { type RefObject, useId, useRef, useState } from 'react';

import { parseKeyterms } from './keyterms';

export function useKeyterms(initial = '') {
  const ref = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(initial);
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
  ref: RefObject<HTMLInputElement | null>;
  value: string;
  error: string | null;
  onChange: (value: string) => void;
  onBlur: () => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={`${id}-terms`} className="font-bold">
        Namen und Orte
      </label>
      <Input
        ref={ref}
        id={`${id}-terms`}
        value={value}
        placeholder="Zum Beispiel: Alfter, Bornheim"
        className="h-[50px] rounded-[14px] bg-background px-4 text-base md:text-base"
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        aria-invalid={error !== null}
        aria-describedby={error === null ? undefined : `${id}-error`}
      />
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}
