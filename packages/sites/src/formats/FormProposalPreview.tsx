import {
  proposalSnapshot,
  type PublicSitePost,
  type SiteFormChoice,
  type SiteFormProposal,
  type SupportedLocale,
} from '@gruenerator/contracts';
import { useMemo } from 'react';

import { useLatestPostsPreview } from '../blog/blogApi';
import { ScaledSitePreview } from '../preview/ScaledSitePreview';

const PHONE = { width: 390, height: 844 };

interface FormProposalPreviewProps {
  proposal: SiteFormProposal;
  choice: SiteFormChoice;
  locale: SupportedLocale;
}

/** One design of a page that does not exist yet, as the click would create it. */
export function FormProposalPreview(props: FormProposalPreviewProps) {
  const { postsFrom } = props.proposal.page;
  return postsFrom ? <WithArticles {...props} source={postsFrom} /> : <Preview {...props} />;
}

function WithArticles({ source, ...props }: FormProposalPreviewProps & { source: string }) {
  return <Preview {...props} latestPosts={useLatestPostsPreview(source)} />;
}

function Preview({
  proposal,
  choice,
  locale,
  latestPosts,
}: FormProposalPreviewProps & { latestPosts?: readonly PublicSitePost[] }) {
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
        {...(latestPosts ? { latestPosts } : {})}
      />
    </div>
  );
}
