import { useUserLandesverbaende } from '@gruenerator/chat';
import { type MarketplaceItemOf } from '@gruenerator/contracts';
import { LANDESVERBAENDE } from '@gruenerator/shared/agents';
import { useMarketplaceKind, useMarketplaceSave } from '@gruenerator/shared/marketplace';
import { sortByUsage } from '@gruenerator/shared/utils';
import { DropdownMenuItem, NotebookThumb, toast } from '@gruenerator/ui';
import { useMemo } from 'react';
import { PiBookmarkSimple } from 'react-icons/pi';

import { EntryRow } from '../../../components/common/EntryRow';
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
import { type ProjekteEntry } from './ProjekteEntries';

import type { NotebookCollection } from '@/types/notebook';

const KIND = 'Notebook';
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
function SavedNotebookRow({ item, isMixed }: { item: SavedNotebook; isMixed: boolean }) {
  const save = useMarketplaceSave();
  return (
    <EntryRow
      href={`/notebooks/${item.notebook.slug}`}
      title={item.title}
      thumb={<NotebookThumb />}
      detail={[
        isMixed ? KIND : null,
        item.authorName ? `Gemerkt · von ${item.authorName}` : 'Gemerkt',
        item.description,
      ]}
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
export function NotebookRow({
  collection: c,
  isOwn,
  isMixed = false,
}: {
  collection: NotebookCollection;
  isOwn: boolean;
  /** Steht zwischen Projekten und Rezepten und nennt deshalb seine Art. */
  isMixed?: boolean;
}) {
  return (
    <EntryRow
      href={`/notebooks/${collectionSlug(c)}`}
      title={c.name}
      thumb={<NotebookThumb />}
      detail={[
        isMixed ? KIND : null,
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
export function SystemNotebookRow({
  entry,
  origin = null,
  isMixed = false,
}: {
  entry: NotebookConfigEntry;
  origin?: string | null;
  isMixed?: boolean;
}) {
  return (
    <EntryRow
      href={entry.path}
      title={entry.title}
      thumb={<NotebookThumb />}
      detail={[isMixed ? KIND : null, origin, entry.description]}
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
export function useNotebookEntries(): {
  entries: ProjekteEntry[];
  note: string;
  isPending: boolean;
} {
  const { own, shared, loading, failed } = useMyNotebooks();
  const lvNotebooks = useLandesverbandNotebooks();
  const { data: usage, isLoading: usageLoading } = useItemUsage('notebook');
  const shownIds = useMemo(
    () => new Set([...own, ...shared, ...lvNotebooks].map((c) => c.id)),
    [own, shared, lvNotebooks]
  );
  const saved = useSavedNotebooks(shownIds);
  const isPending = loading || saved.loading || usageLoading;

  const entries: ProjekteEntry[] = [
    ...own.map((c) => ({
      key: c.id,
      title: c.name,
      render: (isMixed: boolean) => <NotebookRow collection={c} isOwn isMixed={isMixed} />,
    })),
    ...shared.map((c) => ({
      key: c.id,
      title: c.name,
      render: (isMixed: boolean) => <NotebookRow collection={c} isOwn={false} isMixed={isMixed} />,
    })),
    ...lvNotebooks.map((entry) => ({
      key: entry.id,
      title: entry.title,
      render: (isMixed: boolean) => (
        <SystemNotebookRow entry={entry} origin="Dein Landesverband" isMixed={isMixed} />
      ),
    })),
    ...saved.items.map((item) => ({
      key: item.ref,
      title: item.title,
      render: (isMixed: boolean) => <SavedNotebookRow item={item} isMixed={isMixed} />,
    })),
  ];

  return {
    // Erst mit der Nutzung zeigen, sonst springt die Reihenfolge nach dem ersten Bild.
    entries: usageLoading ? [] : sortByUsage(entries, (e) => e.key, usage ?? {}),
    isPending,
    // „Noch keine" nur aus einer bestätigt leeren Liste.
    note: failed
      ? 'Deine Notebooks konnten nicht geladen werden.'
      : isPending
        ? 'Notebooks werden geladen…'
        : 'Noch keine Notebooks. Ein Notebook beantwortet Fragen aus deinen eigenen Dokumenten.',
  };
}
