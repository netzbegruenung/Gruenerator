import { timelineEntries, timelineSentence, type GroupFeedItem } from '@gruenerator/shared/groups';
import { StyleSheet, Text, View } from 'react-native';

import { BODY_FONT } from '../../theme';
import { formatRelativeDate } from '../../utils/date';

import { ProjectListItem } from './ProjectList';
import { useProjectSurface } from './projectSurface';

/** „Neues Rezept von Lena · gestern"; bei Neuem steht „Neu" davor. */
function activityLine(item: GroupFeedItem, isNew: boolean): string {
  const { lead, after } = timelineSentence(item);
  const what = lead || after.charAt(0).toUpperCase() + after.slice(1);
  return [
    isNew ? 'Neu' : null,
    item.sharedByName ? `${what} von ${item.sharedByName}` : what,
    item.sharedAt ? formatRelativeDate(item.sharedAt) : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Was im Projekt zuletzt passiert ist, neueste zuerst: Name, darunter was, wer und wann. */
export function ActivityRows({
  items,
  newKeys,
  limit,
  onOpen,
}: {
  items: readonly GroupFeedItem[];
  newKeys: ReadonlySet<string>;
  limit: number;
  onOpen: (item: GroupFeedItem) => void;
}) {
  const surface = useProjectSurface();
  const entries = timelineEntries(items, newKeys, limit);
  if (entries.length === 0) {
    return (
      <Text style={[styles.empty, { color: surface.muted }]}>Noch ist hier nichts passiert.</Text>
    );
  }
  return (
    <View style={styles.list}>
      {entries.map(({ item, isNew }) => {
        const line = activityLine(item, isNew);
        return (
          <ProjectListItem
            key={item.key}
            onPress={() => onOpen(item)}
            accessibilityLabel={`${item.title}, ${line}`}
          >
            <View style={styles.row}>
              <Text
                style={[styles.title, isNew && styles.isNew, { color: surface.text }]}
                numberOfLines={1}
              >
                {item.title}
              </Text>
              <Text style={[styles.line, { color: surface.muted }]} numberOfLines={1}>
                {line}
              </Text>
            </View>
          </ProjectListItem>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: 10 },
  row: { paddingVertical: 7, gap: 2 },
  title: { fontFamily: BODY_FONT, fontSize: 16 },
  isNew: { fontWeight: '700' },
  line: { fontFamily: BODY_FONT, fontSize: 14 },
  empty: { fontFamily: BODY_FONT, fontSize: 15, paddingHorizontal: 20, paddingBottom: 20 },
});
