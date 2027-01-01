import { useCallback, useEffect, type RefObject } from 'react';
import {
  View,
  StyleSheet,
  findNodeHandle,
  useColorScheme,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { useKeyboardHandler } from 'react-native-keyboard-controller';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';

import { useReduceMotion } from '../../hooks/useAccessibilityPreferences';
import { useTheme } from '../../hooks/useTheme';
import { colors, spacing, borderRadius, chatType } from '../../theme';

import { GlassSurface } from './GlassSurface';

import type { Theme } from '../../theme/colors';
import type { StyleProp, ViewStyle, TextStyle, TextInputInstance } from 'react-native';

/**
 * The app's composer looks:
 *
 * - `card` — input on top, action toolbar in a row below. The tall focal input of
 *   the start/chat/notebook landings and the in-thread chat composer.
 * - `bar`  — one pill-shaped row, input grows between the controls. The
 *   bottom-pinned, keyboard-aware composer on the tab screens.
 * - `adaptive` — a `bar` at rest that grows into two rows while `expanded`, one
 *   tree for both (see `AdaptiveBox`). The Start tab's composer.
 *
 * `ComposerShell` is the look only — no text state, no behaviour. `Composer`
 * (same folder) is the one component that drives it. Web's equivalent split is
 * `GrueneratorComposer`'s `card | pill` variants.
 */
export type ComposerVariant = 'card' | 'bar' | 'adaptive';

/** Default height of the `card` box — the landing heroes' focal input. */
export const COMPOSER_CARD_MIN_HEIGHT = 130;

/**
 * The composer types in `chatBody` — the same tier as the answers above it.
 *
 * It carried its own 19/20 before, a fifth above the system default, and that
 * was a size rather than a decision: nothing else in the app was that big, so
 * the thing you type in read louder than the conversation it joins. Measured
 * against Claude's Android composer on the same handset (x-height 28px against
 * our 32px, i.e. ≈17.5dp against our 20), ours was ~14% larger.
 *
 * `chatBody` rather than a literal 17: it is the tier that means "a sentence
 * someone reads", which is what a draft is, and it moves with the screen
 * through `typeScale` instead of being fitted to one handset.
 */
const LINE_HEIGHT = Number(chatType.chatBody.lineHeight);
const FONT_SIZE = Number(chatType.chatBody.fontSize);

/**
 * PT Sans' own line height, as a multiple of the font size.
 *
 * `(ascender 1018 + |descender| 276) / 1000 unitsPerEm`, read out of the shipped
 * `assets/fonts/PTSans-Regular.ttf` (`hhea`; its `OS/2` typo metrics are
 * identical and `USE_TYPO_METRICS` is off, so CoreText resolves to the same
 * numbers). At 17pt that is 21.998pt of glyph inside a 27pt line box.
 */
const BODY_FONT_LINE_HEIGHT_RATIO = 1.294;

/**
 * How far iOS drops the text below the middle of its own line box.
 *
 * An explicit `lineHeight` reaches iOS as `NSParagraphStyle`'s
 * `minimum/maximumLineHeight`, and TextKit spends the surplus over the font's
 * natural line height ENTIRELY above the glyphs — they end up sitting on the
 * bottom of the box rather than in its centre. React Native knows this and
 * corrects it with an `NSBaselineOffsetAttributeName` of exactly
 * `(lineHeight - fontLineHeight) / 2` — but on the New Architecture only for
 * `<Text>`: `RCTApplyBaselineOffset` is called from `RCTTextLayoutManager.mm`
 * and from nowhere else, while `RCTTextInputComponentView` hands its attributed
 * string straight to the UITextView. So `<TextInput>` keeps the whole error,
 * for the draft and for the placeholder alike.
 *
 * We re-apply it as padding rather than reduce `lineHeight`: the surplus is what
 * gives the wrapped draft its line spacing, and moving it around leaves the
 * input's measured height — and with it the bar's own height — untouched.
 *
 * Android distributes the surplus evenly by itself, hence iOS only. `max(0)`
 * mirrors RN's own early return for a `lineHeight` below the font's.
 */
const IOS_TEXT_BOX_DROP =
  Platform.OS === 'ios'
    ? Math.max(0, (LINE_HEIGHT - FONT_SIZE * BODY_FONT_LINE_HEIGHT_RATIO) / 2)
    : 0;

const BAR_INPUT_PADDING_V = 12;
const BAR_PADDING_V = 5;
const BAR_ICON_SIZE = 38;
const BAR_ACTION_SIZE = 42;
const BAR_MAX_LINES = 4;
const CARD_MAX_LINES = 5;

const BAR_INPUT_HEIGHT = LINE_HEIGHT + BAR_INPUT_PADDING_V * 2;

/**
 * The bar's height while the draft is one line — the shape it is designed as.
 *
 * Derived rather than written down: it was a literal until the type moved under
 * it, and the comment explaining it had been quoting a line height two revisions
 * out of date while the arithmetic used the current one. A formula cannot fall
 * out of step with itself.
 */
const BAR_RESTING_HEIGHT = BAR_INPUT_HEIGHT + BAR_PADDING_V * 2;

// `adaptive`: 44pt buttons, 8 to the edge and 4 between them.
const ADAPTIVE_BUTTON = 44;
const ADAPTIVE_INSET = 8;
const ADAPTIVE_GAP = 4;
const ADAPTIVE_RADIUS = 30;
/** Text edge once the input has the full width to itself. */
const ADAPTIVE_TEXT_EDGE = 20;
/** How far the grown box reaches past the column on each side (20 → 12). */
const ADAPTIVE_OUTSET = 8;
const ADAPTIVE_ROW = ADAPTIVE_INSET + ADAPTIVE_BUTTON;

const GROW = { duration: 360, easing: Easing.bezier(0.2, 0.8, 0.2, 1) };

interface ComposerShellProps {
  variant?: ComposerVariant;
  /** Overrides `useTheme()` for surfaces that thread their own theme (docs sidebar). */
  theme?: Theme;
  /** `card` only. Height of the box at rest; defaults to `COMPOSER_CARD_MIN_HEIGHT`. */
  minHeight?: number;
  /** `bar` only. `floating`: the bar lies over scrolling content on a white page —
   *  Liquid Glass on iOS, a raised white field on Android. */
  surface?: 'plate' | 'floating';
  /**
   * Style for the wrapper around the box. The shell deliberately adds no outer
   * padding or background of its own: a composer embedded in a padded column
   * (landing heroes) must sit flush, while a screen-edge one supplies its own
   * padding, safe-area inset and backdrop.
   */
  style?: StyleProp<ViewStyle>;
  /** `adaptive` only. Two rows instead of one. */
  expanded?: boolean;
  /** `adaptive` only. The field in `input`, to grow in step with its keyboard. */
  inputRef?: RefObject<TextInputInstance | null>;
  /** Above the box — attachment chips, mention suggestions. */
  aboveBox?: React.ReactNode;
  /** The text input. Supplied by the controller, which owns the text state. */
  input: React.ReactNode;
  /** Far-left control — plus menu or settings button. */
  leading?: React.ReactNode;
  /** Beside `leading`, still left-aligned — e.g. the notebook filter accessory.
   *  `adaptive` shows it only while `expanded`. */
  toolbarExtra?: React.ReactNode;
  /** Right before `action` — e.g. the notebook answer-mode chip. */
  beforeAction?: React.ReactNode;
  /** Far-right control — the merged mic / send / cancel button. May be empty on
   *  `adaptive`, where the mic is `beforeAction` and moves into the free place. */
  action: React.ReactNode;
}

export function ComposerShell({
  variant = 'card',
  theme: themeProp,
  minHeight = COMPOSER_CARD_MIN_HEIGHT,
  surface = 'plate',
  expanded = false,
  inputRef,
  style,
  aboveBox,
  input,
  leading,
  toolbarExtra,
  beforeAction,
  action,
}: ComposerShellProps) {
  const resolvedTheme = useTheme();
  const theme = themeProp ?? resolvedTheme;
  const isBar = variant === 'bar';
  // The composer is the plate, not another shade of the page: white on light,
  // the card tone on dark. Both surfaces it sits on (chat vanilla, notebook
  // magenta) are tinted, so `theme.surface` washed into them.
  const dark = useColorScheme() === 'dark';
  const fill = dark ? theme.card : colors.white;

  return (
    <View style={style}>
      {aboveBox}
      {variant === 'adaptive' ? (
        <AdaptiveBox
          fill={fill}
          expanded={expanded}
          inputRef={inputRef}
          input={input}
          leading={leading}
          toolbarExtra={toolbarExtra}
          beforeAction={beforeAction}
          action={action}
        />
      ) : isBar ? (
        // No border and no shadow: the bar sits on the sunrise gradient, and the
        // surface fill alone carries enough contrast to read as a distinct surface.
        surface === 'floating' ? (
          <GlassSurface style={styles.bar}>
            {leading}
            {toolbarExtra}
            {input}
            {beforeAction}
            {action}
          </GlassSurface>
        ) : (
          <View style={[styles.bar, { backgroundColor: fill }]}>
            {leading}
            {toolbarExtra}
            {input}
            {beforeAction}
            {action}
          </View>
        )
      ) : (
        <View style={[styles.card, { backgroundColor: fill, minHeight }]}>
          {input}
          <View style={styles.toolbar}>
            {leading}
            {toolbarExtra}
            <View style={styles.spacer} />
            {beforeAction}
            {action}
          </View>
        </View>
      )}
    </View>
  );
}

/**
 * One row at rest, two while expanded — and the same tree in both.
 *
 * That is the point of it: `bar` and `card` put the input at different places in
 * the tree, so switching between them would remount the TextInput. The field is
 * uncontrolled, so its text, cursor, focus and keyboard would all go with it.
 * Here the input is always the first child and the buttons always lie on the
 * bottom edge; growing only moves margins, on the UI thread.
 */
function AdaptiveBox({
  fill,
  expanded,
  inputRef,
  input,
  leading,
  toolbarExtra,
  beforeAction,
  action,
}: Pick<ComposerShellProps, 'input' | 'leading' | 'toolbarExtra' | 'beforeAction' | 'action'> & {
  fill: string;
  expanded: boolean;
  inputRef: RefObject<TextInputInstance | null> | undefined;
}) {
  const reduceMotion = useReduceMotion();
  const { fontScale } = useWindowDimensions();
  const target = useSharedValue(expanded ? 1 : 0);
  const grow = useSharedValue(expanded ? 1 : 0);
  const extra = useSharedValue(expanded ? 1 : 0);

  const growTo = useCallback(
    (to: 0 | 1) => {
      'worklet';
      if (target.get() === to) return;
      target.set(to);
      if (reduceMotion) {
        grow.set(to);
        extra.set(to);
        return;
      }
      grow.set(withTiming(to, GROW));
      // Last in, first out.
      extra.set(
        to === 1
          ? withDelay(80, withTiming(1, { ...GROW, duration: 300 }))
          : withTiming(0, { duration: 100 })
      );
    },
    [reduceMotion, target, grow, extra]
  );

  useEffect(() => {
    scheduleOnUI(growTo, expanded ? 1 : 0);
  }, [expanded, growTo]);

  // `expanded` decides, but it arrives a React render after the keyboard has set
  // off: the composer rode up small and jumped open on top. The keyboard's own
  // start event is already on the UI thread, so growing begins with it.
  const inputTag = useSharedValue<number | null>(null);
  useEffect(() => {
    inputTag.set(findNodeHandle(inputRef?.current ?? null) ?? null);
  }, [inputRef, inputTag]);
  useKeyboardHandler(
    {
      onStart: (e) => {
        'worklet';
        if (e.progress === 1 && e.target === inputTag.get()) growTo(1);
      },
    },
    [growTo]
  );

  const restLeft = leading ? ADAPTIVE_ROW + ADAPTIVE_GAP : ADAPTIVE_TEXT_EDGE;
  const restRight = ADAPTIVE_ROW + ADAPTIVE_GAP + (action ? ADAPTIVE_BUTTON + ADAPTIVE_GAP : 0);
  // Centred on the one line at rest, which is taller at a large text size.
  const restBottom =
    (LINE_HEIGHT * fontScale + (BAR_INPUT_PADDING_V + BAR_PADDING_V) * 2 - ADAPTIVE_BUTTON) / 2;

  const boxStyle = useAnimatedStyle(() => ({
    marginHorizontal: -ADAPTIVE_OUTSET * grow.get(),
    borderRadius: interpolate(grow.get(), [0, 1], [BAR_RESTING_HEIGHT / 2, ADAPTIVE_RADIUS]),
  }));
  const inputStyle = useAnimatedStyle(() => ({
    marginLeft: interpolate(grow.get(), [0, 1], [restLeft, ADAPTIVE_TEXT_EDGE]),
    marginRight: interpolate(grow.get(), [0, 1], [restRight, ADAPTIVE_TEXT_EDGE]),
    marginBottom: interpolate(grow.get(), [0, 1], [BAR_PADDING_V, ADAPTIVE_ROW]),
  }));
  const rowStyle = useAnimatedStyle(() => ({
    bottom: interpolate(grow.get(), [0, 1], [restBottom, ADAPTIVE_INSET]),
  }));
  const extraStyle = useAnimatedStyle(() => ({
    opacity: extra.get(),
    transform: [
      { translateX: interpolate(extra.get(), [0, 1], [-10, 0]) },
      { scale: interpolate(extra.get(), [0, 1], [0.92, 1]) },
    ],
  }));

  return (
    <Animated.View style={[styles.adaptive, { backgroundColor: fill }, boxStyle]}>
      <Animated.View style={inputStyle}>{input}</Animated.View>
      <Animated.View style={[styles.adaptiveRow, rowStyle]} pointerEvents="box-none">
        {leading}
        <View style={styles.adaptiveExtra} pointerEvents="box-none">
          <Animated.View
            style={[styles.adaptiveExtraContent, extraStyle]}
            pointerEvents={expanded ? 'auto' : 'none'}
            accessibilityElementsHidden={!expanded}
            importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
          >
            {toolbarExtra}
          </Animated.View>
        </View>
        {beforeAction}
        {action}
      </Animated.View>
    </Animated.View>
  );
}

const buttonStyles = StyleSheet.create({
  adaptive: {
    width: ADAPTIVE_BUTTON,
    height: ADAPTIVE_BUTTON,
    borderRadius: ADAPTIVE_BUTTON / 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardAction: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Bar-only. Nothing but size: the row centres them (see `styles.bar`), so
  // neither carries a margin of its own.
  //
  // The sizes stay fixed while the type scales: a touch target is set by the
  // finger, not by the screen it sits on.
  barIcon: {
    width: BAR_ICON_SIZE,
    height: BAR_ICON_SIZE,
    borderRadius: BAR_ICON_SIZE / 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  barAction: {
    width: BAR_ACTION_SIZE,
    height: BAR_ACTION_SIZE,
    borderRadius: BAR_ACTION_SIZE / 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

/**
 * Chrome for a composer's secondary (left) control. Returned as a style rather
 * than a component because the assistant-ui controller renders its buttons
 * through `ComposerPrimitive.*`, which take a `style` and not children slots.
 */
export function composerIconButtonStyle(variant: ComposerVariant): ViewStyle {
  if (variant === 'adaptive') return buttonStyles.adaptive;
  return variant === 'bar' ? buttonStyles.barIcon : buttonStyles.cardIcon;
}

/** Chrome for the merged mic / send / cancel button. Callers add the fill colour. */
export function composerActionButtonStyle(variant: ComposerVariant): ViewStyle {
  if (variant === 'adaptive') return buttonStyles.adaptive;
  return variant === 'bar' ? buttonStyles.barAction : buttonStyles.cardAction;
}

/** Icon size matching the variant's button chrome. */
export function composerIconSize(variant: ComposerVariant): number {
  return variant === 'bar' ? 20 : 22;
}

/** Fill for the send/cancel button in its active (primary) state. */
export const COMPOSER_ACTION_FILL = colors.primary[600];

/**
 * Pressed state for the composer's buttons. Applied on press-in, so the button
 * answers when the finger lands rather than when it lifts; the scale is what
 * makes it read as a physical press on a filled circle, the dim covers the
 * plain glyphs.
 */
export const COMPOSER_PRESSED: ViewStyle = { opacity: 0.7, transform: [{ scale: 0.94 }] };

const inputStyles = StyleSheet.create({
  card: {
    flex: 1,
    ...chatType.chatBody,
    minHeight: 40,
    paddingVertical: 0,
    textAlignVertical: 'top',
  },
  // The two paddings still add up to `BAR_INPUT_PADDING_V * 2` — the input
  // measures the same, the bar keeps its height, and only the text moves up onto
  // the centre line the "+" and the send button already sit on.
  bar: {
    flex: 1,
    ...chatType.chatBody,
    paddingTop: BAR_INPUT_PADDING_V - IOS_TEXT_BOX_DROP,
    paddingBottom: BAR_INPUT_PADDING_V + IOS_TEXT_BOX_DROP,
    paddingLeft: spacing.xxsmall,
  },
  // Like `bar`, but as tall as its text: the box gives it its width and margins.
  adaptive: {
    ...chatType.chatBody,
    paddingTop: BAR_INPUT_PADDING_V - IOS_TEXT_BOX_DROP,
    paddingBottom: BAR_INPUT_PADDING_V + IOS_TEXT_BOX_DROP,
    paddingHorizontal: 0,
  },
});

/**
 * Typography + growth bounds for the input, so both controllers size it alike.
 *
 * The cap counts lines at the system text size (`fontScale`, from
 * `useWindowDimensions`): iOS scales the line height with the text, and a cap in
 * unscaled points held two lines at 200 % — the placeholder's second line was not
 * drawn at all, because UILabel drops a line that does not fit whole (#6271).
 */
export function composerInputStyle(variant: ComposerVariant, fontScale: number): TextStyle {
  const line = LINE_HEIGHT * fontScale;
  return variant === 'card'
    ? { ...inputStyles.card, maxHeight: line * CARD_MAX_LINES }
    : { ...inputStyles[variant], maxHeight: line * BAR_MAX_LINES + BAR_INPUT_PADDING_V * 2 };
}

const styles = StyleSheet.create({
  adaptive: { paddingTop: BAR_PADDING_V },
  adaptiveRow: {
    position: 'absolute',
    left: ADAPTIVE_INSET,
    right: ADAPTIVE_INSET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: ADAPTIVE_GAP,
  },
  // Takes what the buttons leave, so a long model name shortens instead of them.
  adaptiveExtra: { flex: 1, minWidth: 0, flexDirection: 'row' },
  adaptiveExtraContent: { flexShrink: 1, transformOrigin: 'left center' },
  // Elevation is what separates the card from what sits behind it — the landing
  // hero's page background, the chat thread's message list. The in-thread
  // composer had none before this shell and now picks it up.
  // No border, no shadow — the fill alone separates it from the page.
  // 12dp to the edge and 8dp between the controls (measured on the emulator:
  // it was 18 outside and 4.6 between, so the row read as loose at the edges
  // and cramped in the middle).
  card: {
    borderRadius: borderRadius.xlarge,
    paddingHorizontal: 12,
    paddingTop: spacing.small,
    // 12 like the other three sides; at 8 the button row sat visibly closer
    // to the bottom edge than to the sides (re-measured on the emulator).
    paddingBottom: spacing.small,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xsmall,
    marginTop: spacing.xsmall,
  },
  spacer: {
    flex: 1,
  },
  // minHeight is deliberately the natural content height, not a round number
  // above it: it also sets the radius below, so a value in excess of the content
  // would round a shape the bar never actually has. Computed, so the capsule
  // keeps hugging the text when the type scales.
  bar: {
    flexDirection: 'row',
    // Centred, like web's pill (`items-center`). The row was `flex-end` with a
    // per-button `marginBottom` that pinned each glyph onto the LAST text line —
    // exact while the draft was one line, since the line's centre IS the pill's
    // centre then, but visibly wrong the moment it wrapped: at two lines both
    // buttons sat half a line below the middle of a capsule that had grown
    // around them.
    alignItems: 'center',
    // Half the RESTING height, not `full`. `pill` (24) was too little — it left
    // a straight segment on each end and the bar read as a rounded rectangle
    // beside web's capsule (measured on the emulator: the edge stopped curving
    // 23dp in). But `full` tracks half the GROWN height, so every wrapped line
    // widened the end arcs by half a line around buttons that never change size.
    // Freezing it here is web's own fix (`rounded-[1.875rem]`, and the comment
    // above it): a true capsule at rest, a rounded rect once it grows.
    borderRadius: BAR_RESTING_HEIGHT / 2,
    paddingLeft: spacing.xsmall,
    paddingRight: spacing.xxsmall,
    paddingVertical: BAR_PADDING_V,
    minHeight: BAR_RESTING_HEIGHT,
    gap: spacing.xxsmall,
  },
});
