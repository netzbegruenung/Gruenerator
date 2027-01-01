import { Button } from '@gruenerator/ui';
import { PiRecordFill } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { formatPosition } from '../formatMeeting';
import { RECORDING_PATH } from '../paths';

/** Keeps a running recording in sight on every other page. */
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
        to={RECORDING_PATH}
        className="flex items-center gap-xs text-foreground no-underline hover:underline"
      >
        <PiRecordFill aria-hidden className="text-red-600 dark:text-red-400" />
        {label} <span className="tabular-nums">{formatPosition(seconds)}</span>
      </Link>
      <Button size="sm" variant="outline" aria-label="Aufnahme beenden" onClick={onStop}>
        Beenden
      </Button>
    </div>
  );
}
