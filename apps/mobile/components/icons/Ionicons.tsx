import { Ionicons as BaseIonicons } from '@react-native-vector-icons/ionicons';
import { type ComponentProps } from 'react';

/**
 * Every `import { Ionicons } from '@react-native-vector-icons/ionicons'` in the
 * app resolves to this file (`metro.config.js`), so a glyph is decorative unless
 * a call site says otherwise.
 *
 * The library renders the glyph as a `<Text>` holding one private-use character
 * (U+E000-U+F8FF). Inside a Pressable that has no `accessibilityLabel` VoiceOver
 * builds the name from its text children, so a row read "Feuri, Development
 * User, <glyph>"; an icon next to a label became its own focus stop that
 * announces a character no voice has. Measured on the iOS Simulator with
 * `maestro hierarchy` on the drawer footer, the Marktplatz search field, the
 * hero buttons and the template cards (#6271).
 *
 * Props are spread last: pass `accessibilityElementsHidden={false}` on an icon
 * that has to be reachable on its own (it then needs an `accessibilityLabel`).
 */
export function Ionicons(props: ComponentProps<typeof BaseIonicons>) {
  return <BaseIonicons accessibilityElementsHidden importantForAccessibility="no" {...props} />;
}
