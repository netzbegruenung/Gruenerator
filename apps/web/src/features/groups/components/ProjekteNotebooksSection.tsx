import { useUserLandesverbaende } from '@gruenerator/chat';
import { type MarketplaceItemOf } from '@gruenerator/contracts';
import { LANDESVERBAENDE } from '@gruenerator/shared/agents';
import {
  marketplaceHref,
  useMarketplaceKind,
  useMarketplaceSave,
} from '@gruenerator/shared/marketplace';
import { sortByUsage } from '@gruenerator/shared/utils';
import {
  Button,
  DropdownMenuItem,
  overviewAction,
  OverviewGrid,
  OverviewIcon,
  OverviewSection,
  toast,
  WidgetNote,
} from '@gruenerator/ui';
import { type ReactNode, useMemo } from 'react';
import { PiBookmarkSimple, PiBooks, PiPlus, PiStorefront } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { OverviewCard } from '../../../components/common/OverviewCard';
import { servesPath } from '../../../config/product';
import { notebookFavouriteId } from '../../../stores/sidebarFavouritesStore';
import {
  getListedNotebookById,
  type NotebookConfigEntry,
} from '../../notebook/config/notebooksConfig';
import { useSharedNotebookCollections } from '../../notebook/hooks/useSharedNotebookCollections';
import { OwnNotebookActions } from '../../notebook/wissen/OwnNotebookMenu';
import { collectionSlug } from '../../notebook/wissen/useNotebookShelves';
import { useNotebookCollections } from '../../profile/hooks/useProfileData';
import { useItemUsage } from '../../usage/useItemUsage';

import { FavouriteMenuItem } from './FavouriteMenuItem';

import type { NotebookCollection } from '@/types/notebook';

/** Drei Reihen; der Rest auf Wunsch. */
const SHOWN = 6;
const EMPTY: NotebookCollection[] = [];
const isOwned = (c: NotebookCollection) => c.access_source == null || c.access_source === 'owned';
const byName = (a: NotebookCollection, b: NotebookCollection) => a.name.localeCompare(b.name);

/**
 * Eigene Notebooks und die, die andere in ein gemeinsames Projekt geteilt
 * haben (ohne Doppelte). Die System-Notebooks stehen im Marktplatz.
 */
export function useMyNotebooks() {
  const { query } = useNotebookCollections({ isActive: true });
  const sharedQuery = useSharedNotebookCollections();
  const lists = useMemo(() => {
    const ownList = (query.data ?? EMPTY).filter(isOwned);
    const ownIds = new Set(ownList.map((c) => c.id));
    return {
      own: [...ownList].sort(byName),
      shared: (sharedQuery.data ?? EMPTY).filter((c) => !ownIds.has(c.id)).sort(byName),
    };
  }, [query.data, sharedQuery.data]);
  return { ...lists, loading: query.isLoading, failed: query.isError };
}

/**
 * Die Notebooks der eigenen Landesverbände, aus den Profilrollen abgeleitet
 * (`useUserLandesverbaende`, nur Landesgeschäftsstellen-Rollen) — ohne Merken,
 * die Rolle ist die Zuteilung. Nur was diese Instanz anbietet.
 */
function useLandesverbandNotebooks(): NotebookConfigEntry[] {
  const { lvIds } = useUserLandesverbaende();
  return useMemo(
    () =>
      LANDESVERBAENDE.filter((lv) => lvIds?.includes(lv.id))
        .map((lv) => getListedNotebookById(lv.notebookId))
        .filter((entry): entry is NotebookConfigEntry => entry !== undefined),
    [lvIds]
  );
}

type SavedNotebook = MarketplaceItemOf<'notebook'>;

/**
 * Im Marktplatz gemerkte Notebooks (öffentliche und System-Notebooks), ohne
 * die, die schon als eigene oder geteilte dastehen. Nur die erste Seite des
 * Marktplatzes (24), wie früher auf /wissen.
 */
function useSavedNotebooks(shownIds: ReadonlySet<string>) {
  const query = useMarketplaceKind({
    kind: 'notebook',
    scope: 'saved',
    origin: null,
    q: '',
    sort: 'neu',
    platform: 'web',
  });
  const items = useMemo(
    () =>
      query.items.filter(
        (item): item is SavedNotebook =>
          // `saved` fällt beim Entmerken sofort, die Liste lädt erst danach neu.
          item.kind === 'notebook' && item.saved && !shownIds.has(item.ref)
      ),
    [query.items, shownIds]
  );
  return { items, loading: query.isLoading };
}

/** Gemerktes Notebook: „Nicht mehr merken" im Menü, System-Notebooks auch „Zu Favoriten". */
function SavedNotebookCard({ item }: { item: SavedNotebook }) {
  const save = useMarketplaceSave();
  return (
    <OverviewCard
      href={`/notebooks/${item.notebook.slug}`}
      title={item.title}
      badge={<OverviewIcon icon={PiBooks} />}
      detail={[item.authorName ? `Gemerkt · von ${item.authorName}` : 'Gemerkt', item.description]}
      menu={
        <>
          {/* Die Seitenleiste löst nur Registry-Ids und eigene/geteilte Notebooks auf. */}
          {item.origin !== 'oeffentlich' && <FavouriteMenuItem favouriteId={item.ref} />}
          <DropdownMenuItem
            onClick={() =>
              save.mutate(item, {
                onError: () => toast.error('Merken konnte nicht geändert werden.'),
              })
            }
          >
            <PiBookmarkSimple />
            Nicht mehr merken
          </DropdownMenuItem>
        </>
      }
    />
  );
}

/** Eigenes oder geteiltes Notebook; Bearbeiten, Teilen und Löschen nur am eigenen. */
export function NotebookCard({
  collection: c,
  isOwn,
}: {
  collection: NotebookCollection;
  isOwn: boolean;
}) {
  return (
    <OverviewCard
      href={`/notebooks/${collectionSlug(c)}`}
      title={c.name}
      badge={<OverviewIcon icon={PiBooks} />}
      detail={[
        !isOwn && c.shared_via_groups?.length
          ? `Geteilt in ${c.shared_via_groups.join(', ')}`
          : null,
        c.description,
      ]}
      menu={
        <>
          <FavouriteMenuItem favouriteId={notebookFavouriteId(c.id)} />
          {isOwn && <OwnNotebookActions collection={c} />}
        </>
      }
    />
  );
}

/** System-Notebook: im Menü nur „Zu Favoriten", es gehört niemandem. */
export function SystemNotebookCard({
  entry,
  origin = null,
}: {
  entry: NotebookConfigEntry;
  origin?: string | null;
}) {
  return (
    <OverviewCard
      href={entry.path}
      title={entry.title}
      badge={<OverviewIcon icon={PiBooks} />}
      detail={[origin, entry.description]}
      // Die Registry-Id, wie früher der Stern auf /wissen: die Seitenleiste löst sie schon auf.
      menu={<FavouriteMenuItem favouriteId={entry.id} />}
    />
  );
}

/**
 * „Notebooks" auf `/projekte`: eigene Notebooks, die, die andere in ein
 * gemeinsames Projekt geteilt haben, die der eigenen Landesverbände (per Rolle),
 * und die im Marktplatz gemerkten. Zuletzt Genutztes steht vorn.
 */
export function ProjekteNotebooksSection() {
  const { own, shared, loading, failed } = useMyNotebooks();
  const lvNotebooks = useLandesverbandNotebooks();
  const { data: usage, isLoading: usageLoading } = useItemUsage('notebook');
  const shownIds = useMemo(
    () => new Set([...own, ...shared, ...lvNotebooks].map((c) => c.id)),
    [own, shared, lvNotebooks]
  );
  const saved = useSavedNotebooks(shownIds);

  const rows: { id: string; row: ReactNode }[] = [
    ...own.map((c) => ({
      id: c.id,
      row: <NotebookCard key={c.id} collection={c} isOwn />,
    })),
    ...shared.map((c) => ({
      id: c.id,
      row: <NotebookCard key={c.id} collection={c} isOwn={false} />,
    })),
    ...lvNotebooks.map((entry) => ({
      id: entry.id,
      row: <SystemNotebookCard key={entry.id} entry={entry} origin="Dein Landesverband" />,
    })),
    ...saved.items.map((item) => ({
      id: item.ref,
      row: <SavedNotebookCard key={item.key} item={item} />,
    })),
  ];

  const actions = (
    <div className="-mr-2 flex items-center">
      {servesPath('/marktplatz') && (
        <Button
          asChild
          variant="ghost"
          size="icon-sm"
          className={overviewAction}
          title="Marktplatz"
        >
          <Link to={marketplaceHref({ tab: 'notebooks' })} aria-label="Notebooks im Marktplatz">
            <PiStorefront aria-hidden className="size-[18px]" />
          </Link>
        </Button>
      )}
      <Button
        asChild
        variant="ghost"
        size="icon-sm"
        className={overviewAction}
        title="Neues Notebook"
      >
        <Link to="/notebooks/neu" aria-label="Neues Notebook">
          <PiPlus aria-hidden className="size-[18px]" />
        </Link>
      </Button>
    </div>
  );

  return (
    <OverviewSection title="Notebooks" actions={actions}>
      {rows.length > 0 && !usageLoading ? (
        <OverviewGrid limit={SHOWN}>
          {sortByUsage(rows, (r) => r.id, usage ?? {}).map((r) => r.row)}
        </OverviewGrid>
      ) : (
        // „Noch keine" nur aus einer bestätigt leeren Liste.
        <WidgetNote>
          {failed
            ? 'Deine Notebooks konnten nicht geladen werden.'
            : loading || saved.loading || usageLoading
              ? 'Notebooks werden geladen…'
              : 'Noch keine Notebooks. Ein Notebook beantwortet Fragen aus deinen eigenen Dokumenten.'}
        </WidgetNote>
      )}
    </OverviewSection>
  );
}
