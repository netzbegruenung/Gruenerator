import './friendMeadow.css';

import { type FriendId } from '@gruenerator/contracts';

import feiern from '@/assets/friends/friends-feiern.webp';
import groala from '@/assets/friends/groala-winkt.webp';
import soli from '@/assets/friends/soli-pinsel.webp';

/** Die Wiese am Ende der Seite. Wer schläft, steht nicht darauf. */
export function FriendMeadow({ on }: { on: Record<FriendId, boolean> }) {
  const src = on.assistenz && on.social ? feiern : on.assistenz ? groala : on.social ? soli : null;
  return (
    <div aria-hidden="true" className="friend-meadow">
      {src && <img src={src} alt="" loading="lazy" draggable={false} data-pair={src === feiern} />}
      <svg viewBox="0 0 1440 60" preserveAspectRatio="none">
        <path d="M0 34C220 8 430 22 720 20C1010 18 1230 4 1440 28V61H0Z" />
      </svg>
    </div>
  );
}
