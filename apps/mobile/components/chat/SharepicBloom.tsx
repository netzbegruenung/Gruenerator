import {
  BLOOM_COLORS,
  BLOOM_FLOWERS,
  BLOOM_TINT,
  BLOOM_VIEWBOX,
  DRAW_BEZIER,
  TINT_DELAY_S,
  TINT_DURATION_S,
  TINT_OPACITY,
  WILT_S,
  bloomElapsedMs,
  type BloomFlower,
} from '@gruenerator/chat';
import { memo, useState } from 'react';
import { StyleSheet, View, useColorScheme, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, G, Path } from 'react-native-svg';

const AnimatedG = Animated.createAnimatedComponent(G);
const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const drawEase = Easing.bezierFn(...DRAW_BEZIER);
const wiltEase = Easing.in(Easing.ease);
const tintEase = Easing.ease;

/** Seconds into the flower's current generation, and how far later generations start early. */
function phase(clockS: number, flower: BloomFlower): { locS: number; leadS: number } {
  'worklet';
  const gen = Math.floor(clockS / flower.periodS);
  return { locS: clockS - gen * flower.periodS, leadS: gen === 0 ? 0 : flower.firstDelayS };
}

function clamp01(value: number): number {
  'worklet';
  return Math.min(1, Math.max(0, value));
}

const Stroke = memo(function Stroke({
  flower,
  index,
  clock,
  still,
  color,
}: {
  flower: BloomFlower;
  index: number;
  clock: SharedValue<number>;
  still: boolean;
  color: string;
}) {
  const stroke = flower.strokes[index];
  const length = flower.lengths[index] ?? 1;
  const animatedProps = useAnimatedProps(() => {
    if (still || stroke === undefined) return { strokeDashoffset: 0 };
    const { locS, leadS } = phase(clock.value, flower);
    const progress = clamp01((locS - (stroke[2] - leadS)) / stroke[3]);
    return { strokeDashoffset: length * (1 - drawEase(progress)) };
  });
  if (stroke === undefined) return null;
  return (
    <AnimatedPath
      d={stroke[4]}
      {...(stroke[5] ? { transform: stroke[5] } : {})}
      fill="none"
      stroke={color}
      strokeWidth={stroke[1]}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={[length, length]}
      animatedProps={animatedProps}
    />
  );
});

const Flower = memo(function Flower({
  flower,
  clock,
  still,
  palette,
}: {
  flower: BloomFlower;
  clock: SharedValue<number>;
  still: boolean;
  palette: (typeof BLOOM_COLORS)['light' | 'dark'];
}) {
  const groupProps = useAnimatedProps(() => {
    if (still) return { opacity: 1 };
    const { locS } = phase(clock.value, flower);
    const wiltFrom = flower.periodS - WILT_S;
    return { opacity: locS < wiltFrom ? 1 : 1 - wiltEase(clamp01((locS - wiltFrom) / WILT_S)) };
  });
  const tintProps = useAnimatedProps(() => {
    if (still) return { opacity: TINT_OPACITY };
    const { locS, leadS } = phase(clock.value, flower);
    return {
      opacity: TINT_OPACITY * tintEase(clamp01((locS - (TINT_DELAY_S - leadS)) / TINT_DURATION_S)),
    };
  });

  return (
    <AnimatedG animatedProps={groupProps}>
      {flower.key === '' && (
        <AnimatedCircle
          cx={BLOOM_TINT.cx}
          cy={BLOOM_TINT.cy}
          r={BLOOM_TINT.r}
          fill={palette.k}
          animatedProps={tintProps}
        />
      )}
      {flower.strokes.map((stroke, i) => (
        <Stroke
          // A fixed, generated list that never reorders: the index is its identity.
          // eslint-disable-next-line react/no-array-index-key
          key={i}
          flower={flower}
          index={i}
          clock={clock}
          still={still}
          color={stroke[0] === 't' ? palette.t : palette.k}
        />
      ))}
    </AnimatedG>
  );
});

/**
 * The placeholder a sharepic sits in while it is drafted and drawn: web's
 * `SharepicBloom` — the launch-video sunflower and meadow, drawn stroke by
 * stroke, each flower on its own grow/stand/wilt cycle. Strokes, timing and
 * colours come from `@gruenerator/chat`, so both platforms draw the same bloom.
 *
 * Web drives it with CSS keyframes; here one clock runs on the UI thread and
 * every stroke derives its dash offset from it. `anchor` (the message id) puts
 * the drafting frame and the card's render frame on the same clock, so the
 * hand-over continues the drawing instead of restarting it. Reduced motion
 * shows the finished drawing.
 */
export function SharepicBloom({
  anchor = null,
  style,
}: {
  anchor?: string | null;
  style?: StyleProp<ViewStyle>;
}) {
  const dark = useColorScheme() === 'dark';
  const palette = dark ? BLOOM_COLORS.dark : BLOOM_COLORS.light;
  const still = useReducedMotion();
  const [startS] = useState(() => bloomElapsedMs(anchor) / 1000);
  const clock = useSharedValue(startS);
  useFrameCallback((frame) => {
    clock.value = startS + frame.timeSinceFirstFrame / 1000;
  }, !still);

  return (
    <View
      style={[styles.frame, { backgroundColor: palette.ground }, style]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Sharepic entsteht"
    >
      <Svg width="100%" height="100%" viewBox={BLOOM_VIEWBOX} preserveAspectRatio="xMidYMid slice">
        {BLOOM_FLOWERS.map((flower) => (
          <Flower key={flower.key} flower={flower} clock={clock} still={still} palette={palette} />
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden' },
});
