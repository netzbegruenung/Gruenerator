import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Image } from 'expo-image';
import { type RefObject } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputInstance,
  View,
  type TextStyle as RNTextStyle,
} from 'react-native';

import { useTheme } from '../../../hooks/useTheme';
import { resolveWebUrl } from '../../../services/webOrigin';
import { BODY_FONT, HEADING_FONT_BOLD, colors } from '../../../theme';

import { edited, lockedParagraphs, type EditorBlock, type TextStyle } from './articleBlocks';

/** The ring of the block being edited, as in the design: light green with a 2 px green edge. */
export const activeBlockStyle = {
  backgroundColor: colors.primary[50],
  borderColor: colors.primary[600],
};

const TEXT_STYLES: Record<TextStyle, RNTextStyle> = {
  paragraph: { fontFamily: BODY_FONT, fontSize: 17, lineHeight: 26 },
  heading2: { fontFamily: HEADING_FONT_BOLD, fontSize: 22, lineHeight: 28 },
  heading3: { fontFamily: HEADING_FONT_BOLD, fontSize: 19, lineHeight: 26 },
  quote: { fontFamily: BODY_FONT, fontSize: 17, lineHeight: 26, fontStyle: 'italic' },
};

const PLACEHOLDER: Record<TextStyle, string> = {
  paragraph: 'Text schreiben',
  heading2: 'Überschrift',
  heading3: 'Überschrift',
  quote: 'Zitat',
};

/**
 * The article's blocks: text and lists as text fields, pictures as pictures, and formatted
 * paragraphs (bold, links …) as they are, opened in the web editor on a tap.
 */
export function ArticleBlocksView({
  blocks,
  activeId,
  editable,
  inputs,
  onFocus,
  onChange,
  onRemove,
  onLockedPress,
}: {
  blocks: readonly EditorBlock[];
  activeId: string | null;
  editable: boolean;
  /** Text fields by block id, so the toolbar can move the cursor to a new block. */
  inputs: RefObject<Map<string, TextInputInstance>>;
  onFocus: (id: string) => void;
  onChange: (block: EditorBlock) => void;
  onRemove: (id: string) => void;
  onLockedPress: () => void;
}) {
  const theme = useTheme();
  const register = (id: string) => (input: TextInputInstance | null) => {
    if (input) inputs.current.set(id, input);
    else inputs.current.delete(id);
  };

  return blocks.map((block) => {
    const active = block.id === activeId;
    const frame = [styles.block, active && activeBlockStyle];
    if (block.kind === 'text' || block.kind === 'list') {
      const style = block.kind === 'list' ? TEXT_STYLES.paragraph : TEXT_STYLES[block.style];
      return (
        <View
          key={block.id}
          style={[
            frame,
            block.kind === 'text' && block.style === 'quote' && styles.quote,
            block.kind === 'list' && styles.listRow,
          ]}
        >
          {block.kind === 'list' ? (
            <Ionicons
              name={block.ordered ? 'list-circle-outline' : 'list-outline'}
              size={20}
              color={theme.textGreen}
              style={styles.listIcon}
            />
          ) : null}
          <TextInput
            ref={register(block.id)}
            value={block.text}
            editable={editable}
            multiline
            scrollEnabled={false}
            placeholder={block.kind === 'list' ? 'Ein Punkt pro Zeile' : PLACEHOLDER[block.style]}
            placeholderTextColor={theme.textSecondary}
            onFocus={() => onFocus(block.id)}
            onChangeText={(text) => onChange(edited(block, { text }))}
            onKeyPress={(e) => {
              if (e.nativeEvent.key === 'Backspace' && block.text === '') onRemove(block.id);
            }}
            accessibilityLabel={
              block.kind === 'list'
                ? 'Liste'
                : block.style === 'paragraph'
                  ? 'Absatz'
                  : 'Überschrift'
            }
            style={[styles.input, style, { color: theme.text }]}
          />
        </View>
      );
    }
    if (block.kind === 'image') {
      return (
        <View key={block.id} style={frame}>
          <Image
            source={{ uri: resolveWebUrl(block.src) }}
            style={styles.image}
            contentFit="cover"
            accessibilityLabel={block.alt || 'Bild im Artikel'}
          />
          {editable ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Bild entfernen"
              onPress={() => onRemove(block.id)}
              style={styles.removeImage}
              hitSlop={6}
            >
              <Ionicons name="close" size={20} color={colors.white} />
            </Pressable>
          ) : null}
        </View>
      );
    }
    // A formatted paragraph: shown with its marks, edited in the web editor.
    return (
      <Pressable
        key={block.id}
        accessibilityRole="button"
        accessibilityHint="Formatierter Text, wird im Web-Editor bearbeitet"
        onPress={onLockedPress}
        style={frame}
      >
        {lockedParagraphs(block.source).map((runs, i) => (
          <Text
            key={i}
            style={[
              block.source.type === 'heading' ? TEXT_STYLES.heading2 : TEXT_STYLES.paragraph,
              { color: theme.text },
            ]}
          >
            {runs.map((run, j) => (
              <Text
                key={j}
                style={[
                  run.bold && styles.bold,
                  run.italic && styles.italic,
                  (run.underline || run.href) && styles.underline,
                  run.href ? { color: theme.textGreen } : null,
                ]}
              >
                {run.text}
              </Text>
            ))}
          </Text>
        ))}
      </Pressable>
    );
  });
}

const styles = StyleSheet.create({
  block: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'transparent',
    gap: 6,
  },
  quote: { borderLeftWidth: 4, borderLeftColor: colors.primary[300] },
  listRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  listIcon: { marginTop: 3 },
  input: { flex: 1, padding: 0, margin: 0, textAlignVertical: 'top' },
  image: { width: '100%', aspectRatio: 4 / 3, borderRadius: 12 },
  removeImage: {
    position: 'absolute',
    top: 16,
    right: 20,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(11,15,13,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bold: { fontWeight: '700' },
  italic: { fontStyle: 'italic' },
  underline: { textDecorationLine: 'underline' },
});
