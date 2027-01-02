import { type FriendId } from '@gruenerator/contracts';
import { FRIEND_BLINK_MS, friendBlinkDelay, type FriendPose } from '@gruenerator/shared/agents';
import { cn } from '@gruenerator/ui';
import { useEffect, useState } from 'react';

import { FRIEND_POSES } from './friendPoses';
import { useReducedMotion } from './useReducedMotion';

import { whenIdle } from '@/utils/whenIdle';

import './friendFigure.css';

/**
 * Ein Friend als 3D-Figur. Alle Posen liegen übereinander, sichtbar ist eine;
 * gewechselt wird im tiefsten Punkt eines kleinen Federns. Reiner Schmuck:
 * Namen und Bedienung trägt das, was die Figur umgibt.
 */
export function FriendFigure({
  friendId,
  pose,
  className,
}: {
  friendId: FriendId;
  pose: FriendPose;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const [allLoaded, setAllLoaded] = useState(false);
  const [blinking, setBlinking] = useState(false);
  // Zählt die Wechsel: Zwei gleiche Keyframes im Wechsel starten das Federn neu.
  const [spring, setSpring] = useState({ pose, count: 0 });
  if (spring.pose !== pose) setSpring({ pose, count: spring.count + 1 });

  useEffect(() => whenIdle(() => setAllLoaded(true)), []);

  const resting = pose === 'ruhe' && !reduced;
  useEffect(() => {
    if (!resting) return;
    let timer: number;
    const plan = () => {
      timer = window.setTimeout(() => {
        if (document.hidden) return plan();
        setBlinking(true);
        timer = window.setTimeout(() => {
          setBlinking(false);
          plan();
        }, FRIEND_BLINK_MS);
      }, friendBlinkDelay());
    };
    plan();
    return () => {
      window.clearTimeout(timer);
      setBlinking(false);
    };
  }, [resting]);

  const shown = resting && blinking ? 'blinzelt' : pose;
  const asleep = pose === 'schlaeft' || pose === 'zu';

  return (
    <span
      aria-hidden="true"
      data-pose={pose}
      data-spring={spring.count > 0 ? spring.count % 2 : undefined}
      className={cn('friend-figure', className)}
    >
      <span className="friend-figure-hop">
        <span className="friend-figure-poses">
          {FRIEND_POSES[friendId]
            .filter((image) => allLoaded || image.pose === shown)
            .map((image) => (
              <img
                key={image.pose}
                src={image.src}
                alt=""
                draggable={false}
                data-shown={image.pose === shown}
                style={{ left: `${image.left}%`, width: `${image.width}%` }}
              />
            ))}
        </span>
      </span>
      {asleep && (
        <span className="friend-figure-zzz">
          <b>z</b>
          <b>z</b>
          <b>z</b>
        </span>
      )}
    </span>
  );
}
