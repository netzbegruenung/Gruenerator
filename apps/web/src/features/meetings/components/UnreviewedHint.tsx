import { type Meeting } from '@gruenerator/contracts';
import { cn } from '@gruenerator/ui';
import { Link } from 'react-router-dom';

import { reviewPath } from '../paths';

/** Says that an evaluation may be wrong, and blocks nothing. Only its owner can review it. */
export function UnreviewedHint({ meeting, className }: { meeting: Meeting; className?: string }) {
  if (meeting.isReviewed) return null;
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-4 rounded-control bg-primary-100 px-4 py-1 text-primary-900 dark:bg-primary-900 dark:text-primary-100',
        className
      )}
    >
      <p className="m-0 min-w-0 flex-1 basis-56 py-2">
        <strong>Noch nicht geprüft</strong>
        {' · '}Namen, Beschlüsse und Aufgaben können falsch sein.
      </p>
      {meeting.isOwner && (
        <Link
          to={reviewPath(meeting)}
          className="inline-flex min-h-11 items-center font-bold text-inherit underline"
        >
          Prüfen
        </Link>
      )}
    </div>
  );
}
