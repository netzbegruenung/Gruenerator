import {
  proposalSnapshot,
  type SiteFormChoice,
  type SiteFormProposal,
  type SupportedLocale,
} from '@gruenerator/contracts';
import { useMemo } from 'react';

import { ScaledSitePreview } from '../preview/ScaledSitePreview';

const PHONE = { width: 390, height: 844 };

/** One design of a page that does not exist yet, as the click would create it. */
export function FormProposalPreview({
  proposal,
  choice,
  locale,
}: {
  proposal: SiteFormProposal;
  choice: SiteFormChoice;
  locale: SupportedLocale;
}) {
  const snapshot = useMemo(
    () => proposalSnapshot(proposal, choice, locale),
    [proposal, choice, locale]
  );
  return (
    <div className="w-full overflow-hidden rounded-2xl bg-grey-100 ring-1 ring-black/10 dark:bg-grey-800 dark:ring-white/15">
      <ScaledSitePreview
        snapshot={snapshot}
        aspectClassName="aspect-[390/844] rounded-none"
        viewport={PHONE}
      />
    </div>
  );
}
