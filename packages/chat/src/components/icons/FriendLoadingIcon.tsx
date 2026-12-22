import { type FriendId } from '@gruenerator/contracts';
import { FRIEND_HOP_FIGURE, FRIEND_HOP_VIEWBOX } from '@gruenerator/shared/agents';

import { cn } from '../../lib/utils';

import type { SVGProps } from 'react';

interface Props extends SVGProps<SVGSVGElement> {
  friendId: FriendId;
  loading?: boolean;
}

const html = (inner: string) => ({ dangerouslySetInnerHTML: { __html: inner } });

/**
 * A friend's animal in place of the spinning cog: it hops and blinks. The classes and their keyframes live in apps/web/src/App.css, for the
 * same CSP reason as GrueneratorHomeIconLoading's. Like the cog, it only runs
 * while loading, because every finished message keeps its icon mounted.
 */
export function FriendLoadingIcon({ friendId, loading = false, ...svgProps }: Props) {
  const { legs, body, eyes } = FRIEND_HOP_FIGURE[friendId];
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={FRIEND_HOP_VIEWBOX} {...svgProps}>
      <g className={cn('friend-figure', loading && 'friend-loading')}>
        <g {...html(legs)} />
        <g className="friend-figure-body">
          <g {...html(body)} />
          <g className="friend-figure-eyes" {...html(eyes)} />
        </g>
      </g>
    </svg>
  );
}
