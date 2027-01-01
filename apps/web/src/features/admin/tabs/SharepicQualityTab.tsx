import { type SharepicQualitySample } from '@gruenerator/contracts';
import { Button, Skeleton } from '@gruenerator/ui';

import { AdminEmptyState, AdminPanel } from '../components/adminUi';
import { FriendSharepicPreview } from '../components/FriendSharepicPreview';
import { useSharepicQualitySamples } from '../hooks/useSharepicQualitySamples';

const DATE_FORMAT = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

/** Textkarte, solange das Bild nicht da ist (oder nicht zu zeichnen war). */
function SampleTextCard({ sample }: { sample: SharepicQualitySample }) {
  return (
    <div className="flex aspect-[4/5] items-center justify-center rounded-lg bg-background-alt p-md text-center text-sm font-medium text-foreground-heading">
      {sample.variant.altText ?? 'Keine Vorschau verfügbar.'}
    </div>
  );
}

/**
 * Chat-Sharepics, deren Erstellung die Person zur Qualitätskontrolle freigegeben
 * hat. Wer sie gemacht hat, liefert die API absichtlich nicht.
 */
export default function SharepicQualityTab() {
  const { data, isPending, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useSharepicQualitySamples();
  const items = data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <AdminPanel
      title="Freigegebene Sharepics"
      description="Nur nach Einwilligung, ohne Gesichter und eigene Fotos. Jede Kopie wird nach 90 Tagen gelöscht, früher bei Widerruf oder wenn das Sharepic gelöscht wird."
    >
      {isPending ? (
        <Skeleton className="h-32 w-full" />
      ) : isError ? (
        <AdminEmptyState>Die Sharepics konnten nicht geladen werden.</AdminEmptyState>
      ) : items.length === 0 ? (
        <AdminEmptyState>Noch keine freigegebenen Sharepics.</AdminEmptyState>
      ) : (
        <div className="flex flex-col gap-md">
          <ul className="m-0 grid list-none grid-cols-2 gap-md p-0 md:grid-cols-3 lg:grid-cols-4">
            {items.map((sample) => (
              <li key={sample.canvasId} className="flex flex-col gap-xs">
                <FriendSharepicPreview
                  variant={sample.variant}
                  fallback={<SampleTextCard sample={sample} />}
                />
                <p className="m-0 text-xs text-grey-600 dark:text-grey-400">
                  {DATE_FORMAT.format(new Date(sample.createdAt))}
                  {sample.variant.label ? ` · ${sample.variant.label}` : ''}
                </p>
              </li>
            ))}
          </ul>
          {hasNextPage && (
            <Button
              variant="outline"
              className="self-center"
              disabled={isFetchingNextPage}
              onClick={() => void fetchNextPage()}
            >
              Mehr laden
            </Button>
          )}
        </div>
      )}
    </AdminPanel>
  );
}
