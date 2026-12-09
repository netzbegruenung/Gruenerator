import { type JSX } from 'react';

import {
  LinkedEntryCard,
  type LinkedEntryCardProps,
} from '../../media-library/components/LinkedEntryCard';
import { useMediathek } from '../../media-library/hooks/useMediathek';

/** One row on a desktop; a phone shows the same six as three short rows. */
const ROW_LIMIT = 6;

/** „Weiter bearbeiten": the designs last worked on, straight back into the editor. */
export function ContinueRow({
  onOpen,
  onDelete,
}: Pick<LinkedEntryCardProps, 'onOpen' | 'onDelete'>): JSX.Element | null {
  const { entries } = useMediathek({ typ: 'design', search: '', sort: 'newest' });
  const designs = entries.flatMap((entry) => (entry.kind === 'canvas' ? [entry] : []));

  if (designs.length === 0) return null;

  return (
    <section aria-labelledby="studio-weiter" className="flex flex-col gap-md">
      <h2 id="studio-weiter" className="m-0 text-xl font-semibold text-foreground-heading">
        Weiter bearbeiten
      </h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {designs.slice(0, ROW_LIMIT).map((entry) => (
          <LinkedEntryCard key={entry.id} entry={entry} onOpen={onOpen} onDelete={onDelete} />
        ))}
      </div>
    </section>
  );
}
