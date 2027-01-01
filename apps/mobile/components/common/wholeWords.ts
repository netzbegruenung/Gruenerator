import { type TextProps } from 'react-native';

/** Past this many words a heading wraps at word boundaries anyway; no line budget is set. */
const MAX_BUDGETED_WORDS = 4;
/** Shrink floor: the heading still grows with the system text size, never below half its size. */
const MIN_FIT_SCALE = 0.5;

type WholeWordProps = Pick<
  TextProps,
  | 'numberOfLines'
  | 'adjustsFontSizeToFit'
  | 'minimumFontScale'
  | 'android_hyphenationFrequency'
  | 'textBreakStrategy'
  | 'lineBreakStrategyIOS'
>;

/**
 * Props that keep a heading from breaking inside a word at the largest system text
 * size (about 310 %, WCAG 1.4.4). Text scaling stays on; only a word that cannot fit
 * the line makes the heading shrink, and nothing is cut off.
 *
 * - iOS has no hyphenation for `Text`, and the line breaker splits a word that is
 *   wider than the line by character. The heading therefore gets a line budget of
 *   one line per word: a split word needs an extra line, which trips
 *   `adjustsFontSizeToFit` and shrinks the text until every word fits on one line.
 * - Android hyphenates at syllable boundaries (`full`) with the high-quality breaker,
 *   so a word that is too wide breaks at a hyphen, not at a random letter.
 */
export function wholeWords(text: string): WholeWordProps {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  // adjustsFontSizeToFit only shrinks within a bounded line count, so it goes with the budget.
  const budget =
    words > 0 && words <= MAX_BUDGETED_WORDS
      ? { numberOfLines: words, adjustsFontSizeToFit: true, minimumFontScale: MIN_FIT_SCALE }
      : {};
  return {
    ...budget,
    android_hyphenationFrequency: 'full',
    textBreakStrategy: 'highQuality',
    lineBreakStrategyIOS: 'standard',
  };
}
