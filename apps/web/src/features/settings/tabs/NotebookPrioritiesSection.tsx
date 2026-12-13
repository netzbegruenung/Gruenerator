import { type NotebookSourcePriority } from '@gruenerator/contracts';
import { LV_CONTENT_TYPE_LABELS } from '@gruenerator/shared/search/collections';
import { useAnnouncement } from '@gruenerator/ui';

import SegmentedControl from '../components/SegmentedControl';
import { SettingsRowLayout } from '../components/SettingsRow';
import SettingsSection from '../components/SettingsSection';

import {
  useLandesverbandCategoryPriorities,
  useSetLandesverbandCategoryPriority,
} from '@/features/landesverband-admin/hooks/useLandesverbandAdmin';

const LEVELS: { value: NotebookSourcePriority; label: string }[] = [
  { value: 'high', label: 'Hoch' },
  { value: 'normal', label: 'Normal' },
  { value: 'low', label: 'Niedrig' },
];

function categoryLabel(contentType: string): string {
  return (LV_CONTENT_TYPE_LABELS as Record<string, string>)[contentType] ?? contentType;
}

/**
 * Welche Kategorien des LV-Notebooks in Antworten vorgehen. Gilt für alle, die
 * das Notebook fragen — im Notebook selbst und im Chat. Österreich hat kein
 * Notebook mit Kategorien; der Abschnitt sagt dann, dass es nichts zu stufen gibt.
 */
export default function NotebookPrioritiesSection({ lvId }: { lvId: string }) {
  const { data, isPending, isError } = useLandesverbandCategoryPriorities(lvId);
  const save = useSetLandesverbandCategoryPriority(lvId);
  useAnnouncement(save.isError ? 'Speichern hat nicht geklappt.' : '', 'assertive');

  // Während des Speicherns zeigt die Zeile die neue Stufe; scheitert es, wieder die gespeicherte.
  const shown = (contentType: string, stored: NotebookSourcePriority) =>
    save.isPending && save.variables?.contentType === contentType
      ? save.variables.priority
      : stored;

  return (
    <SettingsSection
      title="Notebook"
      description="Welche Quellen sollen in Antworten vorgehen? Hoch wird bei Widersprüchen bevorzugt und zuerst zitiert, Niedrig nur ergänzend."
    >
      {isPending ? null : isError ? (
        <p className="m-0 py-3 text-sm text-red-700 dark:text-red-400">
          Die Kategorien ließen sich nicht laden.
        </p>
      ) : data.length === 0 ? (
        <p className="m-0 py-3 text-sm text-grey-500 dark:text-grey-400">
          Dieses Notebook hat keine Kategorien zum Priorisieren.
        </p>
      ) : (
        <div className="divide-y divide-grey-100 dark:divide-grey-800">
          {data.map((row) => (
            <SettingsRowLayout
              key={row.contentType}
              title={categoryLabel(row.contentType)}
              description={`${row.documentCount.toLocaleString('de-DE')} Dok.`}
            >
              <SegmentedControl
                aria-label={`Priorität für ${categoryLabel(row.contentType)}`}
                value={shown(row.contentType, row.priority)}
                options={LEVELS}
                onChange={(priority) => save.mutate({ contentType: row.contentType, priority })}
              />
            </SettingsRowLayout>
          ))}
        </div>
      )}
      {save.isError && (
        <p className="m-0 py-2 text-sm text-red-700 dark:text-red-400">
          Speichern hat nicht geklappt.
        </p>
      )}
    </SettingsSection>
  );
}
