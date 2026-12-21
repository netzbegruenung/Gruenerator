import { ToggleGroup, ToggleGroupItem } from '@gruenerator/ui';
import { type ReactNode } from 'react';

/**
 * Design variants as cards with a preview each, as a radio group: arrow keys move between them.
 * The preview is hidden from assistive tech; the card's label names the variant.
 */
export function DesignChoiceGroup<T extends string>({
  options,
  value,
  onChange,
  labelledBy,
  preview,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  labelledBy: string;
  preview: (value: T) => ReactNode;
}) {
  return (
    <ToggleGroup
      type="single"
      value={value}
      onValueChange={(next) => {
        const option = options.find((entry) => entry.value === next);
        if (option) onChange(option.value);
      }}
      variant="outline"
      aria-labelledby={labelledBy}
      className="grid w-full grid-cols-3 gap-2"
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          className="h-auto flex-col items-stretch gap-1.5 p-1.5 data-[state=on]:ring-2 data-[state=on]:ring-primary-500"
        >
          {preview(option.value)}
          <span className="text-sm font-medium">{option.label}</span>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
