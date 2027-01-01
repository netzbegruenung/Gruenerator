import { type FriendId } from '@gruenerator/contracts';
import { useMediaQuery } from '@gruenerator/shared/hooks';
import { cn } from '@gruenerator/ui';
import { useEffect, useState } from 'react';

import { FRIEND_POSES, type FriendPose } from './friendPoses';

import { whenIdle } from '@/utils/whenIdle';

import './friendFigure.css';

const BLINK_MS = 140;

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
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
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
      timer = window.setTimeout(
        () => {
          if (document.hidden) return plan();
          setBlinking(true);
          timer = window.setTimeout(() => {
            setBlinking(false);
            plan();
          }, BLINK_MS);
        },
        8_000 + Math.random() * 6_000
      );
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
