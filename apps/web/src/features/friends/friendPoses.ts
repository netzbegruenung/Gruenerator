import { type FriendId } from '@gruenerator/contracts';

import groalaBlinzelt from '@/assets/friends/groala-blinzelt.webp';
import groalaJubelt from '@/assets/friends/groala-jubelt.webp';
import groalaKopf from '@/assets/friends/groala-kopf.webp';
import groalaRuhe from '@/assets/friends/groala-ruhe.webp';
import groalaSchaut from '@/assets/friends/groala-schaut.webp';
import groalaSchlaeft from '@/assets/friends/groala-schlaeft.webp';
import groalaWinkt from '@/assets/friends/groala-winkt.webp';
import soliBlinzelt from '@/assets/friends/soli-blinzelt.webp';
import soliFlagge from '@/assets/friends/soli-flagge.webp';
import soliHuepft from '@/assets/friends/soli-huepft.webp';
import soliJubelt from '@/assets/friends/soli-jubelt.webp';
import soliPinsel from '@/assets/friends/soli-pinsel.webp';
import soliRuhe from '@/assets/friends/soli-ruhe.webp';
import soliWinkt from '@/assets/friends/soli-winkt.webp';
import soliZu from '@/assets/friends/soli-zu.webp';

export type FriendPose =
  | 'ruhe'
  | 'blinzelt'
  | 'winkt'
  | 'jubelt'
  | 'schaut'
  | 'kopf'
  | 'schlaeft'
  | 'huepft'
  | 'pinsel'
  | 'flagge'
  | 'zu';

interface PoseImage {
  pose: FriendPose;
  src: string;
  /** Lage im quadratischen Feld, in Prozent: So stehen die Füße in jeder Pose gleich. */
  left: number;
  width: number;
}

export const FRIEND_POSES: Record<FriendId, readonly PoseImage[]> = {
  assistenz: [
    { pose: 'ruhe', src: groalaRuhe, left: 6.92, width: 88.66 },
    { pose: 'blinzelt', src: groalaBlinzelt, left: 6.92, width: 88.66 },
    { pose: 'winkt', src: groalaWinkt, left: 3.53, width: 87.28 },
    { pose: 'jubelt', src: groalaJubelt, left: 6.57, width: 87.97 },
    { pose: 'schaut', src: groalaSchaut, left: 12.09, width: 79.25 },
    { pose: 'kopf', src: groalaKopf, left: 6.5, width: 85.06 },
    { pose: 'schlaeft', src: groalaSchlaeft, left: 3.46, width: 95.99 },
  ],
  social: [
    { pose: 'ruhe', src: soliRuhe, left: 19.53, width: 70.29 },
    { pose: 'blinzelt', src: soliBlinzelt, left: 19.53, width: 70.29 },
    { pose: 'zu', src: soliZu, left: 19.53, width: 70.29 },
    { pose: 'winkt', src: soliWinkt, left: 17.71, width: 75.31 },
    { pose: 'jubelt', src: soliJubelt, left: 9.07, width: 87.45 },
    { pose: 'huepft', src: soliHuepft, left: 3.14, width: 73.5 },
    { pose: 'pinsel', src: soliPinsel, left: -2.44, width: 100 },
    { pose: 'flagge', src: soliFlagge, left: 20.29, width: 104.04 },
  ],
};

/** Welche Pose eine Figur gerade zeigt. `day` ist `YYYY-MM-DD` in Europe/Berlin. */
export function friendPose({
  friendId,
  off,
  cheering,
  gesture,
  open,
  hover,
  day,
}: {
  friendId: FriendId;
  off: boolean;
  cheering: boolean;
  gesture: FriendPose | null;
  open: boolean;
  hover: boolean;
  day: string;
}): FriendPose {
  const soli = friendId === 'social';
  if (off) return soli ? 'zu' : 'schlaeft';
  if (cheering) return 'jubelt';
  if (gesture) return gesture;
  if (open) return soli ? 'pinsel' : 'schaut';
  if (hover) return 'winkt';
  // Europatag
  return soli && day.endsWith('-05-09') ? 'flagge' : 'ruhe';
}
