import { type FriendId } from '@gruenerator/contracts';
import { berlinDay } from '@gruenerator/shared/utils';
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';

import { type FriendPose } from './friendPoses';
import { useReducedMotion } from './useReducedMotion';

import { type BriefingCardId } from '@/features/monitor/briefing/BriefingCard';

export interface FriendGesture {
  friendId: FriendId;
  pose: FriendPose;
}

export interface FriendPeek {
  card: BriefingCardId;
  friendId: FriendId;
  leaving: boolean;
}

/** Wer hinter welcher Karte hervorlugt und dort gefragt werden kann. */
export const CARD_FRIEND: Partial<Record<BriefingCardId, FriendId>> = {
  themen: 'assistenz',
  keywords: 'social',
  trends: 'social',
  lvposts: 'social',
  wichtig: 'assistenz',
  gruene: 'assistenz',
  landesverbaende: 'assistenz',
};

const TURN_ORDER: readonly FriendId[] = ['assistenz', 'social'];
const GESTURES: Record<FriendId, readonly FriendPose[]> = {
  assistenz: ['winkt', 'kopf', 'schaut'],
  social: ['winkt', 'huepft', 'pinsel'],
};
const GESTURE_MS: Partial<Record<FriendPose, number>> = { huepft: 900, winkt: 2_200 };
const DEFAULT_GESTURE_MS = 3_600;

/** So lange muss nach Scrollen oder Tippen Ruhe sein. */
const QUIET_MS = 4_000;
const RETRY_MS = 12_000;
const FIRST_PEEK_MS = 200_000;
const NEXT_PEEK_MS = 240_000;
const PEEK_MS = 3_000;
const PEEK_LEAVE_MS = 260;
const GREETED_KEY = 'gruenerator:friends-begruesst';

const pick = <T>(items: readonly T[]): T | undefined =>
  items[Math.floor(Math.random() * items.length)];

const isTyping = () => !!document.activeElement?.matches('input, textarea, select');

/** Die Figur steht auf der Oberkante ihrer Karten: Ist die aus dem Bild, ist sie es auch. */
const figureGone = (cards: HTMLElement | null | undefined) =>
  !!cards && cards.getBoundingClientRect().top <= 0;

/** Merkt sich die Begrüßung des Tages; `false`, wenn es sie schon gab. */
function claimGreeting(): boolean {
  const today = berlinDay(new Date());
  try {
    if (localStorage.getItem(GREETED_KEY) === today) return false;
    localStorage.setItem(GREETED_KEY, today);
    return true;
  } catch {
    // Ohne Speicher käme die Begrüßung bei jeder Karte: lieber gar keine.
    return false;
  }
}

/**
 * Was die Friends von sich aus tun: alle 45–80 s eine kleine Geste, abwechselnd,
 * und etwa alle vier Minuten lugt einer hinter einer Karte hervor. Nie beim
 * Scrollen, Tippen oder Einstellen (`paused`) und nie bei reduzierter Bewegung.
 */
export function useFriendMotion({
  on,
  paused,
  figureRefs,
  cardRefs,
}: {
  on: Record<FriendId, boolean>;
  paused: boolean;
  /** Je Friend das Element, auf dessen Oberkante die Figur steht. */
  figureRefs: RefObject<Partial<Record<FriendId, HTMLElement | null>>>;
  cardRefs: RefObject<Partial<Record<BriefingCardId, HTMLElement | null>>>;
}) {
  const reduced = useReducedMotion();
  const [gesture, setGesture] = useState<FriendGesture | null>(null);
  const [peek, setPeek] = useState<FriendPeek | null>(null);
  const peekFrom = useRef<number | null>(null);
  const last = useRef<FriendGesture | null>(null);

  const { social, assistenz } = on;
  const active = !paused && !reduced && (social || assistenz);

  const dismissPeek = useCallback(
    () => setPeek((p) => (p && !p.leaving ? { ...p, leaving: true } : p)),
    []
  );

  useEffect(() => {
    if (!gesture) return;
    const timer = window.setTimeout(
      () => setGesture(null),
      GESTURE_MS[gesture.pose] ?? DEFAULT_GESTURE_MS
    );
    return () => window.clearTimeout(timer);
  }, [gesture]);

  useEffect(() => {
    if (!peek) return;
    const timer = window.setTimeout(
      () => (peek.leaving ? setPeek(null) : dismissPeek()),
      peek.leaving ? PEEK_LEAVE_MS : PEEK_MS
    );
    return () => window.clearTimeout(timer);
  }, [peek, dismissPeek]);

  useEffect(() => {
    if (!active) return;
    const awake = { social, assistenz };
    peekFrom.current ??= Date.now() + FIRST_PEEK_MS;
    let busyAt = Number.NEGATIVE_INFINITY;
    let timer: number;

    const visibleCards = () =>
      (Object.entries(CARD_FRIEND) as [BriefingCardId, FriendId][]).filter(([card, friendId]) => {
        const gone = awake[friendId] && figureGone(figureRefs.current[friendId]);
        const top = gone && cardRefs.current[card]?.getBoundingClientRect().top;
        return typeof top === 'number' && top > 50 && top < window.innerHeight - 60;
      });

    const plan = (ms = 45_000 + Math.random() * 35_000) => {
      timer = window.setTimeout(act, ms);
    };
    const act = () => {
      if (document.hidden || isTyping() || Date.now() - busyAt < QUIET_MS) return plan(RETRY_MS);

      if (Date.now() >= (peekFrom.current ?? 0)) {
        const spot = pick(visibleCards());
        if (spot) {
          peekFrom.current = Date.now() + NEXT_PEEK_MS;
          setPeek((p) => p ?? { card: spot[0], friendId: spot[1], leaving: false });
          return plan();
        }
      }

      const candidates = TURN_ORDER.filter((id) => awake[id]);
      const friendId = candidates.find((id) => id !== last.current?.friendId) ?? candidates[0];
      const pose = friendId && pick(GESTURES[friendId].filter((g) => g !== last.current?.pose));
      if (pose) {
        last.current = { friendId, pose };
        setGesture(last.current);
      }
      plan();
    };

    const onBusy = (event: Event) => {
      busyAt = Date.now();
      if (event.type !== 'pointerdown') dismissPeek();
    };
    const events = ['wheel', 'touchmove', 'keydown', 'pointerdown'] as const;
    for (const type of events) window.addEventListener(type, onBusy, { passive: true });
    plan();
    return () => {
      window.clearTimeout(timer);
      for (const type of events) window.removeEventListener(type, onBusy);
    };
  }, [active, social, assistenz, figureRefs, cardRefs, dismissPeek]);

  /** Beim ersten Aufklappen des Tages schaut der zuständige Friend kurz vorbei. */
  const greet = (card: BriefingCardId) => {
    const friendId = CARD_FRIEND[card];
    if (!active || !friendId || !on[friendId] || !figureGone(figureRefs.current[friendId])) return;
    if (claimGreeting()) setPeek({ card, friendId, leaving: false });
  };

  return {
    gesture: active ? gesture : null,
    peek: active ? peek : null,
    dismissPeek,
    greet,
  };
}
