import { cn } from '@gruenerator/ui';
import { PiConfetti } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { isAdminOnlyTool, useCanSeeAdminTools } from '../../config/adminToolsGate';

import { useWrapped } from './hooks/useWrapped';

/**
 * "Wrapped 2026 ansehen" on a Landesverband's notebook overview. Renders only
 * when the published edition carries a story for this LV — never a dead link.
 * While Wrapped is admin only (adminToolsGate), nobody else even asks the API.
 */
export function WrappedOverviewLink(props: { lvId: string; className?: string }) {
  return useCanSeeAdminTools() || !isAdminOnlyTool('wrapped') ? (
    <WrappedOverviewLinkInner {...props} />
  ) : null;
}

function WrappedOverviewLinkInner({ lvId, className }: { lvId: string; className?: string }) {
  const { data } = useWrapped(false);
  if (!data?.stories.some((story) => story.lvId === lvId)) return null;

  return (
    <Link
      to={`/wrapped/${lvId}`}
      className={cn(
        'inline-flex items-center gap-2 rounded-full bg-[#1F3F33] px-4 py-2 text-sm font-semibold text-white no-underline hover:bg-[#285040] focus-visible:outline-2 focus-visible:outline-offset-2',
        className
      )}
    >
      <PiConfetti aria-hidden className="size-4" />
      Wrapped {data.edition} ansehen
    </Link>
  );
}
