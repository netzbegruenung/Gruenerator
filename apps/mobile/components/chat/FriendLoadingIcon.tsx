import { type FriendId } from '@gruenerator/contracts';
import { FRIEND_HOP_FIGURE, FRIEND_HOP_VIEWBOX } from '@gruenerator/shared/agents';
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { SvgXml } from 'react-native-svg';

// Native counterpart of web's FriendLoadingIcon: same figure, same cycles
// (`friend-hop`, `friend-squash`, `friend-blink` in apps/web/src/App.css). The
// parts are stacked layers and only whole views move, so no SVG is redrawn per
// frame.

const HOP_MS = 1300;
const BLINK_MS = 3200;

const [BOX_X, BOX_Y, BOX_SIZE] = FRIEND_HOP_VIEWBOX.split(' ').map(Number) as [
  number,
  number,
  number,
];
/** A viewBox coordinate as percent of the layer, for `transformOrigin`. */
const pctX = (x: number) => `${((x - BOX_X) / BOX_SIZE) * 100}%` as const;
const pctY = (y: number) => `${((y - BOX_Y) / BOX_SIZE) * 100}%` as const;

const layer = (inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${FRIEND_HOP_VIEWBOX}">${inner}</svg>`;

export function FriendLoadingIcon({ friendId, size }: { friendId: FriendId; size: number }) {
  const { legs, body, eyes } = FRIEND_HOP_FIGURE[friendId];
  const still = useReducedMotion();
  const hop = useSharedValue(0);
  const blink = useSharedValue(0);
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (still) {
      // Reduced motion keeps a sign of life, without movement.
      opacity.value = withRepeat(
        withTiming(0.6, { duration: 1200, reduceMotion: ReduceMotion.Never }),
        -1,
        true,
        undefined,
        ReduceMotion.Never
      );
      return;
    }
    hop.value = withRepeat(withTiming(1, { duration: HOP_MS, easing: Easing.linear }), -1);
    blink.value = withRepeat(withTiming(1, { duration: BLINK_MS, easing: Easing.linear }), -1);
  }, [still, hop, blink, opacity]);

  const figureStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [
      {
        translateY:
          (size / BOX_SIZE) *
          interpolate(
            hop.value,
            [0, 0.3, 0.34, 0.4, 0.52, 0.6, 0.66, 0.72, 1],
            [0, 0, -9, -15, -17, -14, -8, 0, 0]
          ),
      },
    ],
  }));
  const bodyStyle = useAnimatedStyle(() => {
    const at = [0, 0.14, 0.28, 0.42, 0.6, 0.74, 0.88, 1];
    return {
      transform: [
        { scaleX: interpolate(hop.value, at, [1, 1, 1.06, 0.97, 0.97, 1.07, 1, 1]) },
        { scaleY: interpolate(hop.value, at, [1, 1, 0.92, 1.04, 1.04, 0.92, 1, 1]) },
      ],
    };
  });
  const eyesStyle = useAnimatedStyle(() => ({
    transform: [{ scaleY: interpolate(blink.value, [0, 0.44, 0.47, 0.5, 1], [1, 1, 0.08, 1, 1]) }],
  }));

  return (
    <Animated.View style={[{ width: size, height: size }, figureStyle]}>
      <SvgXml xml={layer(legs)} width={size} height={size} />
      <Animated.View style={[StyleSheet.absoluteFill, styles.body, bodyStyle]}>
        <SvgXml xml={layer(body)} width={size} height={size} />
        <Animated.View style={[StyleSheet.absoluteFill, styles.eyes, eyesStyle]}>
          <SvgXml xml={layer(eyes)} width={size} height={size} />
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  body: { transformOrigin: [pctX(60), pctY(112), 0] },
  eyes: { transformOrigin: [pctX(60), pctY(65), 0] },
});
