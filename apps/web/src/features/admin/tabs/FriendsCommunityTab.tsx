import { type SharepicQualitySample } from '@gruenerator/contracts';
import { Button, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger } from '@gruenerator/ui';

import { AdminEmptyState, AdminPanel } from '../components/adminUi';
import { FriendSharepicPreview } from '../components/FriendSharepicPreview';
import { useCommunityPosts, useSharepicQualitySamples } from '../hooks/useFriendsCommunity';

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

function SharepicList() {
  const { data, isPending, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useSharepicQualitySamples();
  const items = data?.pages.flatMap((p) => p.items) ?? [];

  if (isPending) return <Skeleton className="h-32 w-full" />;
  if (isError)
    return <AdminEmptyState>Die Sharepics konnten nicht geladen werden.</AdminEmptyState>;
  if (items.length === 0) return <AdminEmptyState>Noch keine geteilten Sharepics.</AdminEmptyState>;
  return (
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
        <LoadMore disabled={isFetchingNextPage} onClick={() => void fetchNextPage()} />
      )}
    </div>
  );
}

function PostList() {
  const { data, isPending, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useCommunityPosts();
  const items = data?.pages.flatMap((p) => p.items) ?? [];

  if (isPending) return <Skeleton className="h-32 w-full" />;
  if (isError) return <AdminEmptyState>Die Posts konnten nicht geladen werden.</AdminEmptyState>;
  if (items.length === 0) return <AdminEmptyState>Noch keine geteilten Posts.</AdminEmptyState>;
  return (
    <div className="flex flex-col gap-md">
      <ul className="m-0 flex list-none flex-col gap-md p-0">
        {items.map((post) => (
          <li key={post.messageId} className="rounded-lg bg-background-alt p-md">
            <p className="m-0 text-xs text-grey-600 dark:text-grey-400">
              {DATE_FORMAT.format(new Date(post.createdAt))} · {post.recipe}
            </p>
            <p className="m-0 mt-xs text-sm break-words whitespace-pre-wrap text-foreground">
              {post.content}
            </p>
          </li>
        ))}
      </ul>
      {hasNextPage && (
        <LoadMore disabled={isFetchingNextPage} onClick={() => void fetchNextPage()} />
      )}
    </div>
  );
}

function LoadMore({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  return (
    <Button variant="outline" className="self-center" disabled={disabled} onClick={onClick}>
      Mehr laden
    </Button>
  );
}

/**
 * Was Personen nach Einwilligung mit der Friends-Community geteilt haben. Von
 * wem es stammt, liefert die API absichtlich nicht.
 */
export default function FriendsCommunityTab() {
  return (
    <Tabs defaultValue="sharepics">
      <TabsList>
        <TabsTrigger value="sharepics">Sharepics</TabsTrigger>
        <TabsTrigger value="posts">Posts</TabsTrigger>
      </TabsList>
      <TabsContent value="sharepics">
        <AdminPanel
          title="Geteilte Sharepics"
          description="Nur nach Einwilligung, ohne Gesichter und eigene Fotos. Jede Kopie wird nach 90 Tagen gelöscht, früher bei Widerruf oder wenn das Sharepic gelöscht wird."
        >
          <SharepicList />
        </AdminPanel>
      </TabsContent>
      <TabsContent value="posts">
        <AdminPanel
          title="Geteilte Posts"
          description="Chat-Antworten mit Social-Media-Rezept, die jemand nach Einwilligung kopiert hat, ohne Mailadressen und Telefonnummern. Gelöscht nach 90 Tagen, früher bei Widerruf oder mit dem Chat."
        >
          <PostList />
        </AdminPanel>
      </TabsContent>
    </Tabs>
  );
}
