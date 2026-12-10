import { type SubtitleWord } from '@gruenerator/contracts';
import { formatSpeechDuration, sentenceAt, transcriptParagraphs } from '@gruenerator/shared/utils';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT, HEADING_FONT_BOLD, borderRadius, colors, spacing } from '../../theme';

interface SpeechTranscriptProps {
  words: readonly SubtitleWord[];
  /** Klartext für Reden ohne Wort-Zeitstempel. */
  transcript: string;
  currentTime: number;
  onSeek: (seconds: number) => void;
}

/** Markiert die Treffer; bei Zeichen, deren Kleinschreibung die Länge ändert, ohne Markierung. */
function highlight(text: string, query: string, mark: object): ReactNode {
  const lower = text.toLowerCase();
  if (!query || lower.length !== text.length) return text;
  const parts: ReactNode[] = [];
  let from = 0;
  let at = lower.indexOf(query, from);
  while (at !== -1) {
    if (at > from) parts.push(text.slice(from, at));
    parts.push(
      <Text key={at} style={mark}>
        {text.slice(at, at + query.length)}
      </Text>
    );
    from = at + query.length;
    at = lower.indexOf(query, from);
  }
  if (parts.length === 0) return text;
  if (from < text.length) parts.push(text.slice(from));
  return parts;
}

/** Das Transkript zum Video: Absätze mit Zeitmarke, jeder Satz springt dorthin. */
export function SpeechTranscript({
  words,
  transcript,
  currentTime,
  onSeek,
}: SpeechTranscriptProps) {
  const theme = useTheme();
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const paragraphs = useMemo(() => transcriptParagraphs(words), [words]);
  const active = sentenceAt(paragraphs, currentTime);
  const mark = { backgroundColor: colors.secondary[200], color: colors.grey[900] };

  return (
    <View style={styles.root}>
      <Text style={[styles.heading, { color: theme.text }]} accessibilityRole="header">
        Transkript
      </Text>
      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Im Transkript suchen"
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel="Im Transkript suchen"
        autoCorrect={false}
        clearButtonMode="while-editing"
        returnKeyType="search"
        style={[
          styles.search,
          { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      />
      {paragraphs.length === 0 ? (
        <Text style={[styles.body, { color: theme.text }]}>
          {highlight(transcript, query, mark)}
        </Text>
      ) : (
        paragraphs.map((paragraph) => {
          const stamp = formatSpeechDuration(paragraph[0]!.start);
          return (
            <View key={paragraph[0]!.index} style={styles.paragraph}>
              <Pressable
                onPress={() => onSeek(paragraph[0]!.start)}
                accessibilityRole="button"
                accessibilityLabel={`Ab ${stamp} abspielen`}
                hitSlop={8}
              >
                <Text style={[styles.stamp, { color: theme.textGreen }]}>{stamp}</Text>
              </Pressable>
              <Text style={[styles.body, { color: theme.text }]}>
                {paragraph.map((sentence, i) => {
                  const isActive = sentence.index === active;
                  return [
                    i > 0 ? ' ' : null,
                    <Text
                      key={sentence.index}
                      onPress={() => onSeek(sentence.start)}
                      accessibilityState={{ selected: isActive }}
                      style={
                        isActive ? [styles.active, { backgroundColor: theme.backgroundAlt }] : null
                      }
                    >
                      {highlight(sentence.text, query, mark)}
                    </Text>,
                  ];
                })}
              </Text>
            </View>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.small },
  heading: { fontFamily: HEADING_FONT_BOLD, fontSize: 18 },
  search: {
    fontFamily: BODY_FONT,
    fontSize: 16,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: borderRadius.medium,
    paddingHorizontal: spacing.small,
  },
  paragraph: { gap: 2 },
  stamp: { fontFamily: BODY_FONT, fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  body: { fontFamily: BODY_FONT, fontSize: 16, lineHeight: 24 },
  active: { fontWeight: '600' },
});
