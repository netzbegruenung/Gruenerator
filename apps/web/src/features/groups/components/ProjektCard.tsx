import {
  getGroupInitials,
  buildGroupPath,
  GROUP_COLOR_STYLES,
  resolveGroupColor,
  type GroupSummary,
  useSetGroupArchived,
} from '@gruenerator/shared/groups';
import { DropdownMenuItem, toast } from '@gruenerator/ui';
import { HiOutlineArchive } from 'react-icons/hi';

import { OverviewCard } from '../../../components/common/OverviewCard';
import { getToolTheme } from '../../../config/toolTheme';
import { projektFavouriteId } from '../../../stores/sidebarFavouritesStore';
import { resolveApiAssetUrl } from '../../../utils/platform';

import { FavouriteMenuItem } from './FavouriteMenuItem';

/** Nur, was die Karte unterscheidet: archiviert oder das System-Projekt. Keine Mitgliederzahl. */
function projektMeta(projekt: GroupSummary): string | null {
  if (projekt.archived_at) return 'Archiviert';
  if (projekt.is_system) return 'Für alle';
  return null;
}

/**
 * Projekt-Karte (`OverviewCard`): Bild oder Initialen, Name und Beschreibung.
 * Eine gewählte Projektfarbe färbt nur das runde Abzeichen.
 */
export function ProjektCard({ projekt }: { projekt: GroupSummary }) {
  const colorKey = resolveGroupColor(projekt.color);
  const palette = colorKey ? GROUP_COLOR_STYLES[colorKey] : null;
  const base = getToolTheme('projekte');
  const setArchived = useSetGroupArchived(projekt.id);
  // Fläche und Schrift stammen aus demselben geprüften Farbsatz, in beiden Modi.
  const badgeTone = palette
    ? 'bg-(--tile-bg) text-(--tile-title) dark:bg-(--tile-bg-dark) dark:text-(--tile-title-dark)'
    : base
      ? `${base.tile} ${base.title}`
      : 'bg-grey-50 text-foreground dark:bg-grey-800/40';
  const toneVars = palette
    ? ({
        '--tile-bg': palette.light.bg,
        '--tile-bg-dark': palette.dark.bg,
        '--tile-title': palette.light.title,
        '--tile-title-dark': palette.dark.title,
      } as React.CSSProperties)
    : undefined;

  const archived = !!projekt.archived_at;
  const toggleArchived = () =>
    setArchived.mutate(!archived, {
      onSuccess: () =>
        toast.success(archived ? 'Projekt wiederhergestellt.' : 'Projekt archiviert.'),
      onError: (err: Error) => toast.error(err.message || 'Projekt konnte nicht geändert werden.'),
    });

  return (
    <OverviewCard
      href={buildGroupPath(projekt)}
      title={projekt.name}
      detail={[projektMeta(projekt), projekt.description]}
      badge={
        <span
          style={toneVars}
          className={`flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full ${badgeTone}`}
        >
          {projekt.avatar_url ? (
            // avatar_url is the stored filename, not a URL; it changes on every
            // upload, so it doubles as the cache-buster.
            <img
              src={resolveApiAssetUrl(
                `/api/auth/groups/${projekt.id}/avatar?v=${encodeURIComponent(projekt.avatar_url)}`
              )}
              alt=""
              className="size-full object-cover"
            />
          ) : (
            <span className="text-[13px]">{getGroupInitials(projekt.name)}</span>
          )}
        </span>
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
