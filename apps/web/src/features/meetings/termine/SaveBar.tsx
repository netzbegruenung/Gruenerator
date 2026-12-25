import { type ReactNode } from 'react';

import { primaryButton } from '../components/buttons';
import { ErrorText } from '../components/ErrorText';

/** Stays at the bottom of the screen: where things stand, and the button that saves. */
export function SaveBar({
  children,
  submitLabel,
  isSaving,
  isDisabled,
  error,
}: {
  children: ReactNode;
  submitLabel: string;
  isSaving: boolean;
  isDisabled: boolean;
  error: string | null;
}) {
  return (
    <div className="sticky mt-6 bottom-[max(16px,env(safe-area-inset-bottom))] z-5 rounded-[36px] border border-solid border-grey-200 bg-background p-2 pl-5 shadow-lg min-[700px]:p-3 min-[700px]:pl-6 dark:border-grey-700">
      {error && <ErrorText className="pr-3 pb-2">{error}</ErrorText>}
      <div className="flex items-center justify-between gap-3">
        <strong aria-live="polite" className="min-w-0 leading-tight">
          {children}
        </strong>
        <button
          type="submit"
          disabled={isDisabled || isSaving}
          className={`${primaryButton} shrink-0 whitespace-nowrap max-[699px]:px-4.5`}
        >
          {isSaving ? 'Wird gespeichert …' : submitLabel}
        </button>
      </div>
    </div>
  );
}
