import { getGroupInitials } from '@gruenerator/shared/groups';
import { Badge, Button, SectionHeader } from '@gruenerator/ui';
import { memo, useMemo, useState } from 'react';
import { HiUserGroup } from 'react-icons/hi';

import { getToolTheme } from '../../../config/toolTheme';
import { useDiscoverPublicGroups, useRequestToJoin } from '../hooks/useGroupRequests';

import { TileCard, type TileTone } from './TileCard';

const FALLBACK_TONE: TileTone = {
  tile: 'bg-grey-50 dark:bg-grey-800/40',
  icon: 'text-secondary-600 dark:text-secondary-400',
  title: 'text-foreground-heading',
  desc: 'text-muted-foreground',
};

interface PublicGroupsSectionProps {
  onSuccessMessage: (msg: string) => void;
  onErrorMessage: (msg: string) => void;
}

const PublicGroupsSection = memo(
  ({ onSuccessMessage, onErrorMessage }: PublicGroupsSectionProps) => {
    const { data: publicGroups } = useDiscoverPublicGroups();
    const requestToJoin = useRequestToJoin();
    const [search, setSearch] = useState('');
    const [pendingId, setPendingId] = useState<string | null>(null);
    const tone = getToolTheme('projekte') ?? FALLBACK_TONE;

    const filtered = useMemo(() => {
      const groups = publicGroups ?? [];
      const q = search.trim().toLowerCase();
      if (!q) return groups;
      return groups.filter((g) => g.name.toLowerCase().includes(q));
    }, [publicGroups, search]);

    if (!publicGroups || publicGroups.length === 0) return null;

    const handleRequest = (groupId: string) => {
      setPendingId(groupId);
      requestToJoin.mutate(groupId, {
        onSuccess: () => onSuccessMessage('Beitrittsanfrage gesendet.'),
        onError: (error: Error) => onErrorMessage(error.message),
        onSettled: () => setPendingId(null),
      });
    };

    return (
      <div className="mt-xl">
        <SectionHeader
          title="Öffentliche Projekte"
          searchQuery={search}
          onSearchChange={setSearch}
        />
        {filtered.length === 0 ? (
          <p className="text-sm text-grey-500 dark:text-grey-400 py-md text-center">
            Keine öffentlichen Projekte gefunden.
          </p>
        ) : (
          // Dasselbe Raster und dieselbe Kachel wie „Deine Rezepte". Ohne Link:
          // ein fremdes Projekt hat keine Seite, die man vor dem Beitritt öffnen kann.
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(240px,1fr))] sm:gap-4">
            {filtered.map((group) => {
              const isPending = group.request_status === 'pending';
              const wasDenied = group.request_status === 'denied';
              const isSubmitting = pendingId === group.id && requestToJoin.isPending;
              return (
                <TileCard
                  key={group.id}
                  title={group.name}
                  tone={tone}
                  badge={<span className="text-sm font-bold">{getGroupInitials(group.name)}</span>}
                  meta={[`${group.member_count} Mitglied${group.member_count === 1 ? '' : 'er'}`]}
                  description={group.description}
                  action={
                    isPending ? (
                      <Badge variant="outline" className="rounded-full">
                        Anfrage gesendet
                      </Badge>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="rounded-full border-0 bg-white/80 hover:bg-white dark:bg-white/10 dark:hover:bg-white/20"
                        disabled={isSubmitting}
                        onClick={() => handleRequest(group.id)}
                      >
                        <HiUserGroup className="size-4" />
                        {wasDenied ? 'Erneut anfragen' : 'Beitritt anfragen'}
                      </Button>
                    )
                  }
                />
              );
            })}
          </div>
        )}
      </div>
    );
  }
);

PublicGroupsSection.displayName = 'PublicGroupsSection';

export default PublicGroupsSection;
