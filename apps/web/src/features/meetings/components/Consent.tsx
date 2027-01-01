import { MEETING_CONSENT } from '@gruenerator/shared/utils';
import { Checkbox } from '@gruenerator/ui';
import { type Ref, useId } from 'react';

/** Without this tick nothing is recorded or uploaded. Every dialog opens with it empty. */
export function Consent({
  checked,
  onChange,
  ref,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ref?: Ref<HTMLButtonElement>;
}) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer items-start gap-3 rounded-2xl bg-primary-50 p-4 text-foreground dark:bg-primary-950"
    >
      <Checkbox
        {...(ref ? { ref } : {})}
        id={id}
        className="mt-0.5 size-5"
        checked={checked}
        onCheckedChange={(value) => onChange(value === true)}
      />
      {MEETING_CONSENT}
    </label>
  );
}
