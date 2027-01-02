import { type FriendId } from '@gruenerator/contracts';
import {
  FRIEND_CHEER_MS,
  FRIEND_GESTURES,
  friendGestureMs,
  type FriendPose,
} from '@gruenerator/shared/agents';
import { berlinDay } from '@gruenerator/shared/utils';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useReduceMotion } from '../../hooks/useAccessibilityPreferences';
import { useScreenActive } from '../../hooks/useScreenActive';

const ORDER: readonly FriendId[] = ['assistenz', 'social'];
/** After scrolling it has to be quiet this long before one of them moves. */
const QUIET_MS = 4_000;
const RETRY_MS = 5_000;
const GREET_MS = 900;
const GREETED_KEY = 'friends-begruesst';

const nextGesture = () => 25_000 + Math.random() * 10_000;
const pick = <T>(items: readonly T[]): T | undefined =>
  items[Math.floor(Math.random() * items.length)];

/** Remembers today's greeting; `false` when there has been one. */
async function claimGreeting(): Promise<boolean> {
  const today = berlinDay(new Date());
  if ((await AsyncStorage.getItem(GREETED_KEY)) === today) return false;
  await AsyncStorage.setItem(GREETED_KEY, today);
  return true;
}

/**
 * What both Friends do on their page: about every 30 seconds one of them makes
 * a small gesture, in turns; the first one in sight waves once a day; a tap
 * makes them wave. Nothing moves by itself while someone scrolls, while the
 * page is not in front, or with reduced motion.
 */
export function useFriendStage(on: Record<FriendId, boolean>) {
  const still = useReduceMotion();
  const moving = useScreenActive() && !still;
  const [visible, setVisible] = useState<Record<FriendId, boolean>>({
    assistenz: false,
    social: false,
  });
  const [gesture, setGesture] = useState<{ friendId: FriendId; pose: FriendPose } | null>(null);
  const scrolledAt = useRef(Number.NEGATIVE_INFINITY);
  const last = useRef<{ friendId: FriendId; pose: FriendPose } | null>(null);

  const play = useCallback((friendId: FriendId, pose: FriendPose) => {
    last.current = { friendId, pose };
    setGesture({ friendId, pose });
  }, []);

  useEffect(() => {
    if (!gesture) return;
    const timer = setTimeout(
      () => setGesture(null),
      gesture.pose === 'jubelt' ? FRIEND_CHEER_MS : friendGestureMs(gesture.pose)
    );
    return () => clearTimeout(timer);
  }, [gesture]);

  const groala = on.assistenz && visible.assistenz;
  const soli = on.social && visible.social;

  useEffect(() => {
    if (!moving || (!groala && !soli)) return;
    const awake = { assistenz: groala, social: soli };
    let timer: ReturnType<typeof setTimeout>;
    const plan = (ms: number) => {
      timer = setTimeout(() => {
        if (Date.now() - scrolledAt.current < QUIET_MS) return plan(RETRY_MS);
        const able = ORDER.filter((id) => awake[id]);
        const friendId = able.find((id) => id !== last.current?.friendId) ?? able[0];
        const pose =
          friendId && pick(FRIEND_GESTURES[friendId].filter((g) => g !== last.current?.pose));
        if (pose) play(friendId, pose);
        plan(nextGesture());
      }, ms);
    };
    plan(nextGesture());
    return () => clearTimeout(timer);
  }, [moving, groala, soli, play]);

  const greeted = useRef(false);
  const greeter = groala ? 'assistenz' : soli ? 'social' : null;
  useEffect(() => {
    if (!moving || !greeter || greeted.current) return;
    const timer = setTimeout(() => {
      greeted.current = true;
      // Without storage it would greet every time: rather not at all.
      claimGreeting().then(
        (first) => first && play(greeter, 'winkt'),
        () => {}
      );
    }, GREET_MS);
    return () => clearTimeout(timer);
  }, [moving, greeter, play]);

  /** Which figures are on screen, as the page measures it. */
  const see = useCallback((friendId: FriendId, seen: boolean) => {
    setVisible((now) => (now[friendId] === seen ? now : { ...now, [friendId]: seen }));
  }, []);
  const scrolled = useCallback(() => {
    scrolledAt.current = Date.now();
  }, []);

  return { still, moving, visible, gesture, play, see, scrolled };
}
