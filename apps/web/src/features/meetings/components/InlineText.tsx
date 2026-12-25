import { cn } from '@gruenerator/ui';
import { useRef, useState } from 'react';

/** Text that is a field: it looks like the finished page and can be typed into. */
export function InlineText({
  label,
  value,
  maxLength,
  isOneLine = false,
  onChange,
  onFocus,
  className,
}: {
  label: string;
  value: string;
  maxLength: number;
  isOneLine?: boolean;
  /** Never called with an empty text; left empty, the field takes back the one it had. */
  onChange: (text: string) => void;
  onFocus: () => void;
  className?: string;
}) {
  const [draft, setDraft] = useState(value);
  const before = useRef(value);
  // The copy underneath makes the field as high as its text.
  const cell = '[grid-area:1/1] min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]';
  return (
    <span
      className={cn(
        '-mx-3 grid rounded-control px-3 py-1.5 focus-within:bg-primary-50 focus-within:outline-2 focus-within:outline-primary-600 hover:bg-primary-50 dark:focus-within:bg-primary-950 dark:hover:bg-primary-950',
        className
      )}
    >
      <span aria-hidden className={cn(cell, 'invisible')}>
        {`${draft} `}
      </span>
      <textarea
        aria-label={label}
        rows={1}
        value={draft}
        maxLength={maxLength}
        onFocus={() => {
          before.current = value;
          onFocus();
        }}
        onKeyDown={(event) => {
          if (isOneLine && event.key === 'Enter') event.preventDefault();
        }}
        onChange={(event) => {
          const text = isOneLine ? event.target.value.replace(/\n/g, ' ') : event.target.value;
          setDraft(text);
          if (text.trim()) onChange(text.trim());
        }}
        onBlur={() => {
          if (draft.trim()) return;
          setDraft(before.current);
          onChange(before.current);
        }}
        className={cn(
          cell,
          'm-0 size-full resize-none overflow-hidden border-none bg-transparent p-0 font-[inherit] text-[length:inherit] leading-[inherit] tracking-[inherit] text-inherit outline-none'
        )}
      />
    </span>
  );
}
