import { EntryList, PeopleThumb, widgetAction } from '@gruenerator/ui';
import { memo, useId, useMemo, useState } from 'react';

import { EntryRow } from '../../../components/common/EntryRow';
import { useDiscoverPublicGroups, useRequestToJoin } from '../hooks/useGroupRequests';

interface PublicGroupsSectionProps {
  /** Das Suchwort aus dem Kopf der Seite. */
  search: string;
  onSuccessMessage: (msg: string) => void;
  onErrorMessage: (msg: string) => void;
}

const PublicGroupsSection = memo(
  ({ search, onSuccessMessage, onErrorMessage }: PublicGroupsSectionProps) => {
    const { data: publicGroups } = useDiscoverPublicGroups();
    const requestToJoin = useRequestToJoin();
    const titleId = useId();
    const [pendingId, setPendingId] = useState<string | null>(null);

    const filtered = useMemo(() => {
      const groups = publicGroups ?? [];
      const q = search.trim().toLowerCase();
      if (!q) return groups;
      return groups.filter((g) => g.name.toLowerCase().includes(q));
    }, [publicGroups, search]);

    if (filtered.length === 0) return null;

    const handleRequest = (groupId: string) => {
      setPendingId(groupId);
      requestToJoin.mutate(groupId, {
        onSuccess: () => onSuccessMessage('Beitrittsanfrage gesendet.'),
        onError: (error: Error) => onErrorMessage(error.message),
        onSettled: () => setPendingId(null),
      });
    };

    return (
      <section aria-labelledby={titleId} className="mt-10">
        <h2 id={titleId} className="m-0 mb-1 text-widget-title font-bold text-foreground-heading">
          Öffentliche Projekte
        </h2>
        {/* Ohne Link: ein fremdes Projekt hat keine Seite, die man vor dem Beitritt öffnen kann. */}
        <EntryList>
          {filtered.map((group) => {
            const isSubmitting = pendingId === group.id && requestToJoin.isPending;
            return (
              <EntryRow
                key={group.id}
                title={group.name}
                thumb={<PeopleThumb />}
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
                      className={widgetAction}
                      disabled={isSubmitting}
                      onClick={() => handleRequest(group.id)}
                    >
                      {group.request_status === 'denied' ? 'Erneut anfragen' : 'Beitritt anfragen'}
                    </button>
                  )
                }
              />
            );
          })}
        </EntryList>
      </section>
    );
  }
);

PublicGroupsSection.displayName = 'PublicGroupsSection';

export default PublicGroupsSection;
