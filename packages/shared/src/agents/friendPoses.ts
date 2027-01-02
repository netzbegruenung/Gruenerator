/**
 * Die Friends als 3D-Figuren, für Web und App: welche Posen es gibt, wo ihr Bild
 * im quadratischen Feld liegt und wann welche zu sehen ist. Die Bilder liegen
 * unter `@gruenerator/shared/assets/friends/<groala|soli>-<pose>.webp`; zeichnen
 * und bewegen tut jede Plattform selbst.
 */
import { type FriendId } from '@gruenerator/contracts';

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

export interface FriendPoseBox {
  pose: FriendPose;
  /** Lage im quadratischen Feld, in Prozent: So stehen die Füße in jeder Pose gleich. */
  left: number;
  width: number;
}

export const FRIEND_POSE_BOXES = {
  assistenz: [
    { pose: 'ruhe', left: 6.92, width: 88.66 },
    { pose: 'blinzelt', left: 6.92, width: 88.66 },
    { pose: 'winkt', left: 3.53, width: 87.28 },
    { pose: 'jubelt', left: 6.57, width: 87.97 },
    { pose: 'schaut', left: 12.09, width: 79.25 },
    { pose: 'kopf', left: 6.5, width: 85.06 },
    { pose: 'schlaeft', left: 3.46, width: 95.99 },
  ],
  social: [
    { pose: 'ruhe', left: 19.53, width: 70.29 },
    { pose: 'blinzelt', left: 19.53, width: 70.29 },
    { pose: 'zu', left: 19.53, width: 70.29 },
    { pose: 'winkt', left: 17.71, width: 75.31 },
    { pose: 'jubelt', left: 9.07, width: 87.45 },
    { pose: 'huepft', left: 3.14, width: 73.5 },
    { pose: 'pinsel', left: -2.44, width: 100 },
    { pose: 'flagge', left: 20.29, width: 104.04 },
  ],
} as const satisfies Record<FriendId, readonly FriendPoseBox[]>;

/** Die Posen, die es von einem Friend als Bild gibt. */
export type FriendPoseOf<F extends FriendId> = (typeof FRIEND_POSE_BOXES)[F][number]['pose'];

/** Die kleinen Gesten, die ein Friend von sich aus macht. */
export const FRIEND_GESTURES: Record<FriendId, readonly FriendPose[]> = {
  assistenz: ['winkt', 'kopf', 'schaut'],
  social: ['winkt', 'huepft', 'pinsel'],
};

const GESTURE_MS: Partial<Record<FriendPose, number>> = { huepft: 900, winkt: 2_200 };

/** Wie lange eine Geste zu sehen ist. */
export const friendGestureMs = (pose: FriendPose): number => GESTURE_MS[pose] ?? 3_600;

/** So lange jubelt ein Friend, wenn seine Nachrichten angehen. */
export const FRIEND_CHEER_MS = 1_300;
/** So lange sind die Augen beim Blinzeln zu. */
export const FRIEND_BLINK_MS = 140;
/** Bis zum nächsten Blinzeln: 8 bis 14 Sekunden. */
export const friendBlinkDelay = (): number => 8_000 + Math.random() * 6_000;

/** Welche Pose eine Figur gerade zeigt. `day` ist `YYYY-MM-DD` in Europe/Berlin. */
export function friendPose({
  friendId,
  off,
  cheering,
  gesture,
  open,
  hover = false,
  day,
}: {
  friendId: FriendId;
  off: boolean;
  cheering: boolean;
  gesture: FriendPose | null;
  open: boolean;
  /** Nur mit der Maus. */
  hover?: boolean;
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
