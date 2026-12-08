import { tabOfItem, type NewSinceVisit } from '@gruenerator/shared/groups';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT } from '../../theme';

import { type AppProjectTab } from './projectTabs';
import { useProjekteTone } from './projekteTone';

/** „1 Beitrag“ / „2 Beiträge“, „1 Inhalt“ / „2 Inhalte“ – mit Ort dahinter. */
function newRowText(count: number, singular: string, plural: string, place: string) {
  return `${count} ${count === 1 ? singular : plural} ${place}`;
}

/** Karte „Neu seit …“ in der Übersicht; ohne Neues gibt es sie nicht. */
export function ProjectNewCard({
  label,
  news,
  onOpenTab,
  onMarkAllRead,
  onSummarize,
}: {
  label: string;
  news: NewSinceVisit;
  onOpenTab: (tab: AppProjectTab) => void;
  onMarkAllRead: () => void;
  /** Nur ab zwei Einträgen. */
  onSummarize: (() => void) | null;
}) {
  const theme = useTheme();
  const tone = useProjekteTone();
  if (news.latest.length === 0) return null;

  const rows: { tab: AppProjectTab; text: string }[] = [];
  if (news.posts.length > 0) {
    rows.push({
      tab: 'austausch',
      text: newRowText(news.posts.length, 'Beitrag', 'Beiträge', 'im Austausch'),
    });
  }
  const office = news.contents.filter((i) => tabOfItem(i) === 'office').length;
  const studio = news.contents.filter((i) => tabOfItem(i) === 'studio').length;
  if (office > 0)
    rows.push({ tab: 'office', text: newRowText(office, 'Inhalt', 'Inhalte', 'im Office') });
  if (studio > 0)
    rows.push({ tab: 'studio', text: newRowText(studio, 'Inhalt', 'Inhalte', 'im Studio') });

  return (
    <View style={[styles.card, { backgroundColor: theme.card }]}>
      <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">
        {label}
      </Text>
      {rows.map((row) => (
        <Pressable
          key={row.tab}
          onPress={() => onOpenTab(row.tab)}
          accessibilityRole="button"
          style={styles.row}
        >
          <Text style={[styles.rowText, { color: theme.text }]}>{row.text}</Text>
          <Text style={[styles.chevron, { color: theme.textSecondary }]}>›</Text>
        </Pressable>
      ))}
      <View style={styles.actions}>
        {onSummarize ? (
          <Pressable onPress={onSummarize} accessibilityRole="button" style={styles.action}>
            <Text style={[styles.actionText, { color: tone.accent }]}>Zusammenfassen</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={onMarkAllRead} accessibilityRole="button" style={styles.action}>
          <Text style={[styles.actionText, { color: tone.accent }]}>Alles gelesen</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, padding: 16, gap: 6 },
  title: { fontFamily: BODY_FONT, fontSize: 17, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 40 },
  rowText: { flex: 1, fontFamily: BODY_FONT, fontSize: 15 },
  chevron: { fontFamily: BODY_FONT, fontSize: 20 },
  actions: { flexDirection: 'row', gap: 20, paddingTop: 4 },
  action: { minHeight: 36, justifyContent: 'center' },
  actionText: { fontFamily: BODY_FONT, fontSize: 14, fontWeight: '700' },
});
