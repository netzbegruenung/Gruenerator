import { cn } from '@gruenerator/shared/utils';
import { useAnnouncement } from '@gruenerator/ui';

import { type SaveStatus } from '../../draft/useSiteDraftSession';

// Announced through the central announcer; nothing is shown once saved.
const LABELS: Record<Exclude<SaveStatus, 'saved'>, string> = {
  saving: 'Wird gespeichert …',
  offline: 'Offline – Änderungen bleiben auf diesem Gerät',
};

export function SaveStatusChip({ status }: { status: SaveStatus }) {
  useAnnouncement(status === 'saved' ? 'Gespeichert' : LABELS[status], 'polite');
  if (status === 'saved') return <span />;
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-sm py-xs text-xs',
        status === 'offline'
          ? 'border-grey-400 text-foreground'
          : 'border-grey-200 text-grey-600 dark:border-grey-700 dark:text-grey-400'
      )}
    >
      {LABELS[status]}
    </span>
  );
}
