import { Input } from '@gruenerator/ui';
import { memo, useMemo, useState } from 'react';
import { PiGlobe } from 'react-icons/pi';

import { useDiscoverPublicGroups, useRequestToJoin } from '../hooks/useGroupRequests';

import {
  OverviewCard,
  OverviewGrid,
  OverviewIcon,
  OverviewNote,
  OverviewSection,
} from './OverviewCard';
import { PROJECT_CARD_ACTION } from './ProjectCardHeader';

const SHOWN = 6;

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
      <OverviewSection
        title="Öffentliche Projekte"
        actions={
          publicGroups.length > SHOWN && (
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Öffentliche Projekte durchsuchen"
              placeholder="Suchen …"
              className="h-9 w-32 rounded-full sm:w-48"
            />
          )
        }
      >
        {filtered.length === 0 ? (
          <OverviewNote>Keine öffentlichen Projekte gefunden.</OverviewNote>
        ) : (
          // Ohne Link: ein fremdes Projekt hat keine Seite, die man vor dem Beitritt öffnen kann.
          <OverviewGrid limit={SHOWN}>
            {filtered.map((group) => {
              const isSubmitting = pendingId === group.id && requestToJoin.isPending;
              return (
                <OverviewCard
                  key={group.id}
                  title={group.name}
                  badge={<OverviewIcon icon={PiGlobe} />}
                  detail={[
                    `${group.member_count} Mitglied${group.member_count === 1 ? '' : 'er'}`,
                    group.description,
                  ]}
                  action={
                    group.request_status === 'pending' ? (
                      <span className="text-sm text-muted-foreground">Anfrage gesendet</span>
                    ) : (
                      <button
                        type="button"
                        className={PROJECT_CARD_ACTION}
                        disabled={isSubmitting}
                        onClick={() => handleRequest(group.id)}
                      >
                        {group.request_status === 'denied'
                          ? 'Erneut anfragen'
                          : 'Beitritt anfragen'}
                      </button>
                    )
                  }
                />
              );
            })}
          </OverviewGrid>
        )}
      </OverviewSection>
    );
  }
);

PublicGroupsSection.displayName = 'PublicGroupsSection';

export default PublicGroupsSection;
