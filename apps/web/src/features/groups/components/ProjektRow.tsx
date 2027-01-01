import {
  buildGroupPath,
  GROUP_COLOR_STYLES,
  resolveGroupColor,
  type GroupSummary,
  useSetGroupArchived,
} from '@gruenerator/shared/groups';
import { DropdownMenuItem, ImageThumb, ProjectThumb, toast } from '@gruenerator/ui';
import { HiOutlineArchive } from 'react-icons/hi';

import { EntryRow } from '../../../components/common/EntryRow';
import { projektFavouriteId } from '../../../stores/sidebarFavouritesStore';
import { resolveApiAssetUrl } from '../../../utils/platform';

import { FavouriteMenuItem } from './FavouriteMenuItem';

/** Nur, was die Zeile unterscheidet: archiviert oder das System-Projekt. Keine Mitgliederzahl. */
function projektMeta(projekt: GroupSummary): string | null {
  if (projekt.archived_at) return 'Archiviert';
  if (projekt.is_system) return 'Für alle';
  return null;
}

/**
 * Projekt-Zeile (`EntryRow`): Bild oder Ordner, Name und Beschreibung.
 * Eine gewählte Projektfarbe färbt nur die Kachel; `kind` nennt die Art, wo
 * auch anderes in der Liste steht.
 */
export function ProjektRow({
  projekt,
  kind = null,
}: {
  projekt: GroupSummary;
  kind?: string | null;
}) {
  const colorKey = resolveGroupColor(projekt.color);
  const palette = colorKey ? GROUP_COLOR_STYLES[colorKey] : null;
  const setArchived = useSetGroupArchived(projekt.id);

  const archived = !!projekt.archived_at;
  const toggleArchived = () =>
    setArchived.mutate(!archived, {
      onSuccess: () =>
        toast.success(archived ? 'Projekt wiederhergestellt.' : 'Projekt archiviert.'),
      onError: (err: Error) => toast.error(err.message || 'Projekt konnte nicht geändert werden.'),
    });

  return (
    <EntryRow
      href={buildGroupPath(projekt)}
      title={projekt.name}
      detail={[kind, projektMeta(projekt), projekt.description]}
      thumb={
        projekt.avatar_url ? (
          // avatar_url is the stored filename, not a URL; it changes on every
          // upload, so it doubles as the cache-buster.
          <ImageThumb
            src={resolveApiAssetUrl(
              `/api/auth/groups/${projekt.id}/avatar?v=${encodeURIComponent(projekt.avatar_url)}`
            )}
          />
        ) : palette ? (
          // Fläche und Motiv stammen aus demselben geprüften Farbsatz, in beiden Modi.
          <ProjectThumb
            toneClassName="bg-(--tile-bg) text-(--tile-title) dark:bg-(--tile-bg-dark) dark:text-(--tile-title-dark)"
            style={
              {
                '--tile-bg': palette.light.bg,
                '--tile-bg-dark': palette.dark.bg,
                '--tile-title': palette.light.title,
                '--tile-title-dark': palette.dark.title,
              } as React.CSSProperties
            }
          />
        ) : (
          <ProjectThumb />
        )
      }
      menu={
        <>
          <FavouriteMenuItem favouriteId={projektFavouriteId(projekt.id)} />
          {/* Archivieren wie im Projektmenü: nur Admins, nie das System-Projekt.
              Löschen und Verlassen brauchen eine Rückfrage und bleiben dort. */}
          {projekt.isAdmin && !projekt.is_system && (
            <DropdownMenuItem onClick={toggleArchived} disabled={setArchived.isPending}>
              <HiOutlineArchive />
              {archived ? 'Wiederherstellen' : 'Archivieren'}
            </DropdownMenuItem>
          )}
        </>
      }
    />
  );
}
