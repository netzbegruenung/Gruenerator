import { type FriendId } from '@gruenerator/contracts';
import {
  FRIEND_BLINK_MS,
  FRIEND_POSE_BOXES,
  friendBlinkDelay,
  type FriendPose,
  type FriendPoseBox,
} from '@gruenerator/shared/agents';
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type CSSAnimationKeyframes,
} from 'react-native-reanimated';

import { useTheme } from '../../hooks/useTheme';
import { HEADING_FONT_BOLD } from '../../theme';

import { FRIEND_IMAGES } from './friendImages';

// Curves and times are those of web's `friendFigure.css`.
const SPRING = { duration: 420, easing: Easing.bezier(0.3, 1.4, 0.5, 1) };
const RISE = { duration: 700, easing: Easing.bezier(0.2, 1.2, 0.4, 1) };
const HOP_UP = { duration: 357, easing: Easing.bezier(0.23, 1, 0.32, 1) };
const HOP_DOWN = { duration: 306, easing: Easing.bezier(0.5, 0, 0.75, 0) };
const LAND = { duration: 187 };

export const FRIEND_FIGURE_WIDTH: Record<FriendId, number> = { assistenz: 116, social: 110 };

/**
 * A Friend as a 3D figure: all poses lie on top of each other and one is
 * visible, so changing it costs no loading. Only whole views move (transform
 * and opacity), on the UI thread.
 *
 * It comes up from behind the card the first time it is `visible`, and blinks
 * while it is `moving`. Without motion (`still`) the poses just change.
 * Screen readers skip it: what it says stands next to it as text.
 */
export function FriendFigure({
  friendId,
  pose,
  visible,
  moving,
  still,
  onPress,
}: {
  friendId: FriendId;
  pose: FriendPose;
  visible: boolean;
  moving: boolean;
  still: boolean;
  onPress: () => void;
}) {
  const [blinking, setBlinking] = useState(false);
  const canBlink = moving && visible && pose === 'ruhe';
  const shown = blinking && canBlink ? 'blinzelt' : pose;

  useEffect(() => {
    if (!canBlink) return;
    const timer = setTimeout(
      () => setBlinking(!blinking),
      blinking ? FRIEND_BLINK_MS : friendBlinkDelay()
    );
    return () => clearTimeout(timer);
  }, [canBlink, blinking]);

  // 1 = hidden behind the card, 0 = standing on it.
  const below = useSharedValue(1);
  const squash = useSharedValue(0);
  const hop = useSharedValue(0);
  const land = useSharedValue(0);

  useEffect(() => {
    if (visible) below.set(still ? 0 : withTiming(0, RISE));
  }, [visible, still, below]);

  // A new pose springs into place; the first one and a blink do not.
  const before = useRef(pose);
  useEffect(() => {
    if (before.current === pose) return;
    before.current = pose;
    if (still) return;
    squash.set(withSequence(withTiming(1, { duration: 0 }), withTiming(0, SPRING)));
    if (pose !== 'jubelt') return;
    hop.set(withSequence(withTiming(-24, HOP_UP), withTiming(0, HOP_DOWN)));
    land.set(
      withDelay(HOP_UP.duration, withSequence(withTiming(1, HOP_DOWN), withTiming(0, LAND)))
    );
  }, [pose, still, squash, hop, land]);

  const riseStyle = useAnimatedStyle(() => ({
    opacity: below.get() === 1 ? 0 : 1,
    transform: [{ translateY: 120 * below.get() }, { scale: 1 - 0.1 * below.get() }],
  }));
  const hopStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: hop.get() },
      { scaleX: 1 + 0.045 * squash.get() + 0.04 * land.get() },
      { scaleY: 1 - 0.07 * squash.get() - 0.05 * land.get() },
    ],
  }));

  const boxes: readonly FriendPoseBox[] = FRIEND_POSE_BOXES[friendId];
  const images: Partial<Record<FriendPose, number>> = FRIEND_IMAGES[friendId];
  const size = FRIEND_FIGURE_WIDTH[friendId];

  return (
    <View
      // Ends at the card's edge, so whatever is below it is cut off there.
      style={styles.clip}
      pointerEvents="box-none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={`friend-figure-${friendId}`}
    >
      <Pressable
        onPress={onPress}
        accessible={false}
        style={[styles.stand, { width: size, height: size }]}
      >
        <Animated.View style={[styles.fill, riseStyle]}>
          <Animated.View style={[styles.fill, hopStyle]}>
            {boxes.map(({ pose: p, left, width }) => (
              <Image
                key={p}
                source={images[p]}
                testID={p === shown ? `friend-pose-${p}` : undefined}
                // Taller than any pose: the width decides, the feet stay at the bottom.
                style={[
                  styles.pose,
                  { left: `${left}%`, width: `${width}%`, opacity: p === shown ? 1 : 0 },
                ]}
                contentFit="contain"
                contentPosition="bottom"
              />
            ))}
          </Animated.View>
        </Animated.View>
        {(pose === 'schlaeft' || pose === 'zu') && <Snore still={still} />}
      </Pressable>
    </View>
  );
}

const SNORE: CSSAnimationKeyframes = {
  '0%': { opacity: 0, transform: [{ translateY: 14 }, { scale: 0.6 }] },
  '18%': { opacity: 1, transform: [{ translateY: 2 }, { scale: 0.69 }] },
  '70%': { opacity: 1, transform: [{ translateY: -34 }, { scale: 0.93 }] },
  '85%': { opacity: 0, transform: [{ translateY: -44 }, { scale: 1 }] },
  '86%': { opacity: 0, transform: [{ translateY: 0 }, { scale: 1 }] },
  '100%': { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
};
const LETTERS = [
  { top: 0, right: 0, fontSize: 19, delay: 0 },
  { top: -15, right: -14, fontSize: 24, delay: 500 },
  { top: -13, right: 15, fontSize: 14, delay: 1000 },
];

/** Three „z“ that drift up once and then stay. */
function Snore({ still }: { still: boolean }) {
  const theme = useTheme();
  return (
    <View style={styles.snore} pointerEvents="none">
      {LETTERS.map(({ delay, ...place }) => (
        <Animated.Text
          key={delay}
          allowFontScaling={false}
          style={[
            styles.letter,
            place,
            { color: theme.textSecondary },
            !still && {
              animationName: SNORE,
              animationDuration: 3400,
              animationDelay: delay,
              animationTimingFunction: 'ease-out',
              animationFillMode: 'backwards',
            },
          ]}
        >
          z
        </Animated.Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { position: 'absolute', top: -70, right: -20, bottom: 0, width: 166, overflow: 'hidden' },
  stand: { position: 'absolute', right: 20, bottom: -3 },
  fill: { ...StyleSheet.absoluteFill, transformOrigin: '50% 100%' },
  pose: { position: 'absolute', bottom: 0, height: '130%' },
  snore: { position: 'absolute', top: '2%', right: '4%' },
  letter: { position: 'absolute', fontFamily: HEADING_FONT_BOLD },
});
