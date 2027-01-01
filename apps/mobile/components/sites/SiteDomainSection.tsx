import { SITE_DOMAIN_PROBLEM_MESSAGES, SITE_DOMAIN_STATUS_LABEL } from '@gruenerator/contracts';

import { useCheckSiteDomain, useSiteDomain } from '../../hooks/useSites';
import { useNoticeStore } from '../../stores/noticeStore';
import { DetailSection, Hint } from '../agentura/detail/DetailParts';
import { ListGroup, ListRow } from '../common/ListRow';

/**
 * The own domain at a glance: its state and „Jetzt prüfen“. Connecting and disconnecting, with
 * the DNS records to copy, stay in the web editor, where they can be read on a wide screen.
 */
export function SiteDomainSection({
  siteId,
  onOpenEditor,
}: {
  siteId: string;
  onOpenEditor: () => void;
}) {
  const domain = useSiteDomain(siteId, true);
  const check = useCheckSiteDomain(siteId);

  // Own domains switched off on this instance: nothing to show.
  if (domain.data && domain.data.target === null) return null;

  if (domain.isLoading) {
    return (
      <DetailSection title="Eigene Domain">
        <Hint>Wird geladen …</Hint>
      </DetailSection>
    );
  }
  if (domain.isError || !domain.data) {
    return (
      <DetailSection title="Eigene Domain">
        <Hint tone="error">Die Domain konnte nicht geladen werden.</Hint>
      </DetailSection>
    );
  }

  const current = domain.data.domain;
  if (!current) {
    return (
      <DetailSection title="Eigene Domain">
        <ListGroup>
          <ListRow
            icon="globe-outline"
            title="Im Editor einrichten"
            value="Keine eigene Domain verbunden"
            last
            onPress={onOpenEditor}
          />
        </ListGroup>
      </DetailSection>
    );
  }

  const problem =
    current.problem && current.status !== 'active'
      ? SITE_DOMAIN_PROBLEM_MESSAGES[current.problem]
      : null;

  return (
    <DetailSection title="Eigene Domain">
      <ListGroup>
        <ListRow
          icon="globe-outline"
          title={current.hostname}
          value={SITE_DOMAIN_STATUS_LABEL[current.status]}
          valueLines={2}
        />
        <ListRow
          icon="refresh-outline"
          title="Jetzt prüfen"
          accessoryType="none"
          disabled={check.isPending}
          last
          onPress={() =>
            check.mutate(undefined, {
              onError: (e) => useNoticeStore.getState().show('error', e.message),
            })
          }
        />
      </ListGroup>
      {problem ? <Hint>{problem}</Hint> : null}
    </DetailSection>
  );
}
