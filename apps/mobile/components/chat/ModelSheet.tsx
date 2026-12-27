import { animalSvgXml, REASONING_LEVELS, type ModelAnimalFigure } from '@gruenerator/chat';
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { SvgXml } from 'react-native-svg';

import { useReduceMotion } from '../../hooks/useAccessibilityPreferences';
import { useModelChoice } from '../../hooks/useModelChoice';
import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT, chatType, spacing, typeScale } from '../../theme';
import { BottomSheet } from '../common/BottomSheet';
import { SegmentedControl } from '../common/SegmentedControl';

/** What a model that never thinks shows, greyed out: „Maximal“ is an extra of some models. */
const STANDARD_LEVELS = REASONING_LEVELS.filter((level) => level.value !== 'max');

const PEEK = 64;
const HIDDEN = PEEK + 2;

/** The composer's sheet for model and „Nachdenken“. Picking leaves it open. */
export function ModelSheet({
  visible,
  onClose,
  onDismissed,
}: {
  visible: boolean;
  onClose: () => void;
  onDismissed: () => void;
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose} onDismissed={onDismissed}>
      <ModelSheetContent visible={visible} />
    </BottomSheet>
  );
}

function ModelSheetContent({ visible }: { visible: boolean }) {
  const theme = useTheme();
  const isDark = useColorScheme() === 'dark';
  const { animals, active, setSelectedModel, reasoning, saveReasoning } = useModelChoice(visible);

  const neverThinks = reasoning !== null && reasoning.level === null;
  const levels = reasoning?.levels.length ? reasoning.levels : STANDARD_LEVELS;
  const chosen = isDark ? 'rgba(255, 225, 77, 0.15)' : 'rgba(255, 225, 77, 0.35)';

  return (
    <>
      <View
        style={styles.peek}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {animals.map((animal) =>
          animal.figure ? (
            <PeekingAnimal
              key={animal.id}
              figure={animal.figure}
              up={visible && animal.id === active.id}
            />
          ) : null
        )}
      </View>
      {active.paw ? (
        <View style={styles.paws} pointerEvents="none">
          <View style={[styles.paw, { backgroundColor: active.paw }]} />
          <View style={[styles.paw, { backgroundColor: active.paw }]} />
        </View>
      ) : null}

      <ScrollView style={styles.scroll} alwaysBounceVertical={false}>
        <View style={styles.rows} accessibilityRole="radiogroup" accessibilityLabel="Modell">
          {animals.map((animal) => {
            const selected = animal.id === active.id;
            return (
              <Pressable
                key={animal.id}
                onPress={() => setSelectedModel(animal.modelId)}
                style={({ pressed }) => [
                  styles.row,
                  selected && { backgroundColor: chosen },
                  pressed && styles.pressed,
                ]}
                accessibilityRole="radio"
                accessibilityLabel={animal.name}
                accessibilityState={{ checked: selected }}
              >
                <Text style={[styles.name, { color: theme.text }]}>{animal.name}</Text>
                {animal.figure ? (
                  <SvgXml xml={animalSvgXml(animal.figure)} width={36} height={36} />
                ) : null}
              </Pressable>
            );
          })}
        </View>

        <View style={styles.reasoning}>
          <View style={styles.reasoningHead}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>Nachdenken</Text>
            {neverThinks ? (
              <Text style={[styles.label, { color: theme.textSecondary }]}>
                Aus bei {active.name}
              </Text>
            ) : null}
          </View>
          <SegmentedControl
            variant="track"
            accessibilityLabel="Nachdenken"
            value={reasoning?.level?.value ?? null}
            options={levels.map((level) => ({
              value: level.value,
              label: level.label,
              // Four full names do not fit 360dp.
              short: level.value === 'auto' && levels.length > 3 ? 'Auto' : level.label,
              disabled: !reasoning?.level,
            }))}
            onChange={(value) => {
              const level = levels.find((l) => l.value === value);
              if (reasoning && level) saveReasoning(reasoning.key, level.value);
            }}
          />
        </View>
      </ScrollView>
    </>
  );
}

/** An animal behind the sheet's upper edge: the old one ducks before the new one rises. */
function PeekingAnimal({ figure, up }: { figure: ModelAnimalFigure; up: boolean }) {
  const reduceMotion = useReduceMotion();
  const y = useSharedValue(HIDDEN);

  useEffect(() => {
    const to = up ? 0 : HIDDEN;
    if (reduceMotion) y.set(to);
    else if (up)
      y.set(
        withDelay(140, withTiming(to, { duration: 420, easing: Easing.bezier(0.2, 0.8, 0.2, 1) }))
      );
    else y.set(withTiming(to, { duration: 160, easing: Easing.in(Easing.quad) }));
  }, [up, reduceMotion, y]);

  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  return (
    <Animated.View style={[styles.animal, style]}>
      <SvgXml xml={animalSvgXml(figure)} width={PEEK} height={PEEK} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  peek: {
    position: 'absolute',
    top: -PEEK,
    right: 28,
    width: PEEK,
    height: PEEK,
    overflow: 'hidden',
  },
  animal: { position: 'absolute', top: 0, left: 0 },
  paws: {
    position: 'absolute',
    top: -5,
    right: 40,
    width: 40,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  paw: { width: 13, height: 10, borderRadius: 5 },
  // Shrinks below the sheet's maxHeight and scrolls there (large text, landscape).
  scroll: { flexGrow: 0, flexShrink: 1 },
  rows: { paddingHorizontal: spacing.small },
  row: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 18,
    paddingRight: 14,
    borderRadius: 18,
  },
  pressed: { opacity: 0.6 },
  name: { flex: 1, fontFamily: BODY_FONT, fontSize: typeScale(18), fontWeight: '700' },
  reasoning: { paddingTop: 18, paddingHorizontal: spacing.medium },
  reasoningHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xsmall,
    paddingBottom: spacing.xsmall,
  },
  label: { ...chatType.chatSecondary, fontSize: typeScale(15) },
});
