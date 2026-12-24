import { Button } from '@gruenerator/ui';
import { PiRecordFill } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { formatElapsed } from '../../transkription/hooks/useElapsedTime';

/** Opens the list with the record dialog. */
export const RECORD_PATH = '/meetings?aufnehmen=1';

/** Keeps a running recording in sight wherever the dialog is closed. */
export function RecordingPill({
  label,
  seconds,
  onStop,
}: {
  label: string;
  seconds: number;
  onStop: () => void;
}) {
  return (
    <div className="fixed top-20 right-4 z-[9998] flex items-center gap-sm rounded-full border border-grey-300 bg-background py-xs pr-xs pl-md text-sm text-foreground shadow-lg dark:border-grey-600">
      <Link
        to={RECORD_PATH}
        className="flex items-center gap-xs text-foreground no-underline hover:underline"
      >
        <PiRecordFill aria-hidden className="text-red-600 dark:text-red-400" />
        {label} <span className="tabular-nums">{formatElapsed(seconds)}</span>
      </Link>
      <Button size="sm" variant="outline" aria-label="Aufnahme beenden" onClick={onStop}>
        Beenden
      </Button>
    </div>
  );
}
